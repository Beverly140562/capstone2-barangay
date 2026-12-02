const express = require('express');

const router = express.Router();

const { query } = require('../db');
const { auth } = require('../middleware/auth');

router.use(auth);

const asRows = (result) =>
  Array.isArray(result) ? result : result?.rows || [];

// Regular and calamity approvals as (program_id, household_id) pairs.
const APPROVED_PAIRS_SQL = `
  SELECT bv.program_id, bv.household_id
  FROM beneficiary_validation bv
  WHERE LOWER(TRIM(COALESCE(bv.validation_status, ''))) = 'approved'

  UNION

  SELECT cp.program_id, cp.household_id
  FROM calamity_programs cp
  WHERE LOWER(TRIM(COALESCE(cp.status, ''))) = 'approved'
`;

const PUROK_EXPR = `COALESCE(NULLIF(TRIM(h.purok::text), ''), 'Unknown')`;
const VULN_EXPR = `COALESCE(NULLIF(TRIM(h.vulnerability), ''), 'Unclassified')`;

/*
|--------------------------------------------------------------------------
| GET ANALYTICS SUMMARY (unfiltered, all time)
|--------------------------------------------------------------------------
*/
router.get('/summary', async (req, res) => {
  try {
    const total = await query(`SELECT COUNT(*)::int AS n FROM households`);

    const validated = await query(`
      SELECT COUNT(*)::int AS n
      FROM households
      WHERE LOWER(COALESCE(validation_status, '')) = 'validated'
    `);

    const approved = await query(`
      SELECT COUNT(DISTINCT approved.household_id)::int AS n
      FROM (${APPROVED_PAIRS_SQL}) AS approved
    `);

    const pending = await query(`
      SELECT COUNT(*)::int AS n
      FROM households
      WHERE LOWER(COALESCE(validation_status, '')) = 'pending'
    `);

    const byVuln = await query(`
      SELECT
        COALESCE(NULLIF(TRIM(vulnerability), ''), 'Unclassified')
          AS vulnerability,
        COUNT(*)::int AS n
      FROM households
      GROUP BY 1
      ORDER BY 1
    `);

    const byPurok = await query(`
      SELECT
        COALESCE(NULLIF(TRIM(purok::text), ''), 'Unknown') AS purok,
        COUNT(*)::int AS n
      FROM households
      GROUP BY 1
      ORDER BY n DESC
    `);

    // The CASE sits in a subquery so PostgreSQL can GROUP BY "bracket".
    const income = await query(`
      SELECT bracket, COUNT(*)::int AS n
      FROM (
        SELECT
          CASE
            WHEN COALESCE(monthly_income, 0) < 6000 THEN 'Below 6k'
            WHEN monthly_income < 12000 THEN '6k-12k'
            WHEN monthly_income < 20000 THEN '12k-20k'
            ELSE 'Above 20k'
          END AS bracket
        FROM households
      ) x
      GROUP BY bracket
      ORDER BY
        CASE bracket
          WHEN 'Below 6k' THEN 1
          WHEN '6k-12k' THEN 2
          WHEN '12k-20k' THEN 3
          WHEN 'Above 20k' THEN 4
          ELSE 5
        END
    `);

    res.json({
      summary: {
        total_households: Number(total?.[0]?.n || 0),
        validated: Number(validated?.[0]?.n || 0),
        approved: Number(approved?.[0]?.n || 0),
        pending: Number(pending?.[0]?.n || 0),
        total_beneficiaries: Number(approved?.[0]?.n || 0),
      },
      by_vulnerability: byVuln || [],
      by_purok: byPurok || [],
      by_income: income || [],
    });
  } catch (error) {
    console.error('GET /analytics/summary error:', error);
    res.status(500).json({ error: error.message });
  }
});

/*
|--------------------------------------------------------------------------
| GET APPROVED HOUSEHOLDS PER ASSISTANCE PROGRAM (all time)
|--------------------------------------------------------------------------
*/
router.get('/distribution', async (req, res) => {
  try {
    const result = await query(`
      WITH approved_program_households AS (${APPROVED_PAIRS_SQL})

      SELECT
        p.program_id,
        p.program_name,
        COUNT(DISTINCT aph.household_id)::int AS approved_households
      FROM assistance_programs p
      LEFT JOIN approved_program_households aph
        ON aph.program_id = p.program_id
      GROUP BY p.program_id, p.program_name
      ORDER BY approved_households DESC, p.program_name ASC
    `);

    res.json({
      distribution: asRows(result).map((row) => ({
        program_id: row.program_id,
        program_name: row.program_name,
        approved_households: Number(row.approved_households || 0),
      })),
    });
  } catch (error) {
    console.error('GET /analytics/distribution error:', error);
    res.status(500).json({ error: error.message });
  }
});

/*
|--------------------------------------------------------------------------
| GET HOUSEHOLD ANALYTICS (date and Purok filters)
|--------------------------------------------------------------------------
*/
router.get('/analytics', async (req, res) => {
  try {
    // With no filter, show everything. (It used to default to
    // "This Month", which silently hid older households.)
    const {
      dateRange = 'All Time',
      purok = 'All Puroks',
      startDate,
      endDate,
    } = req.query;

    const conditions = [];
    const values = [];

    if (purok && purok !== 'All Puroks') {
      values.push(purok);
      conditions.push(`h.purok::text = $${values.length}`);
    }

    if (dateRange === 'This Month') {
      conditions.push(`
        h.created_at >= date_trunc('month', CURRENT_DATE)
        AND h.created_at < date_trunc('month', CURRENT_DATE)
          + INTERVAL '1 month'
      `);
    }

    if (dateRange === 'Last Month') {
      conditions.push(`
        h.created_at >= date_trunc('month', CURRENT_DATE)
          - INTERVAL '1 month'
        AND h.created_at < date_trunc('month', CURRENT_DATE)
      `);
    }

    if (dateRange === 'This Year') {
      conditions.push(`
        h.created_at >= date_trunc('year', CURRENT_DATE)
        AND h.created_at < date_trunc('year', CURRENT_DATE)
          + INTERVAL '1 year'
      `);
    }

    if (dateRange === 'Custom') {
      if (startDate) {
        values.push(startDate);
        conditions.push(`h.created_at >= $${values.length}::date`);
      }

      if (endDate) {
        values.push(endDate);
        conditions.push(
          `h.created_at < ($${values.length}::date + INTERVAL '1 day')`
        );
      }
    }

    const householdWhere = conditions.length
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    const householdJoinConditions = conditions.length
      ? `AND ${conditions.join(' AND ')}`
      : '';

    // WHERE clause plus one more condition.
    const whereAnd = (extra) =>
      householdWhere ? `${householdWhere} AND ${extra}` : `WHERE ${extra}`;

    // -------------------------------------------------------
    // TOTAL HOUSEHOLDS
    // -------------------------------------------------------
    const totalRows = asRows(
      await query(
        `SELECT COUNT(*)::int AS total FROM households h ${householdWhere}`,
        values
      )
    );

    const total_households = Number(totalRows[0]?.total || 0);

    // -------------------------------------------------------
    // SUBMITTED / REJECTED HOUSEHOLDS (distinct)
    // Pending, Approved and Rejected all count as submitted.
    // -------------------------------------------------------
    const countByStatus = async (statuses) => {
      const list = statuses.map((s) => `'${s}'`).join(', ');

      const rows = asRows(
        await query(
          `
          SELECT COUNT(DISTINCT bv.household_id)::int AS total
          FROM beneficiary_validation bv
          INNER JOIN households h
            ON h.household_id = bv.household_id
          ${whereAnd(
            `LOWER(TRIM(COALESCE(bv.validation_status, ''))) IN (${list})`
          )}
          `,
          values
        )
      );

      return Number(rows[0]?.total || 0);
    };

    const submitted_household_count = await countByStatus([
      'pending',
      'approved',
      'rejected',
    ]);

    const rejected_count = await countByStatus(['rejected']);

    // -------------------------------------------------------
    // HOUSEHOLDS BY PUROK
    // Grouped by the same expression that is selected, so blank
    // and NULL Puroks merge into one "Unknown" row.
    // -------------------------------------------------------
    const purokRows = asRows(
      await query(
        `
        SELECT ${PUROK_EXPR} AS purok, COUNT(*)::int AS n
        FROM households h
        ${householdWhere}
        GROUP BY 1
        `,
        values
      )
    );

    const by_purok = purokRows
      .map((row) => ({ purok: row.purok, n: Number(row.n) }))
      .sort((a, b) =>
        String(a.purok).localeCompare(String(b.purok), undefined, {
          numeric: true,
        })
      );

    // -------------------------------------------------------
    // HOUSEHOLDS BY VULNERABILITY
    // -------------------------------------------------------
    const vulnerabilityRows = asRows(
      await query(
        `
        SELECT ${VULN_EXPR} AS vulnerability, COUNT(*)::int AS n
        FROM households h
        ${householdWhere}
        GROUP BY 1
        ORDER BY n DESC
        `,
        values
      )
    );

    const by_vulnerability = vulnerabilityRows.map((row) => ({
      vulnerability: row.vulnerability,
      n: Number(row.n),
    }));

    // -------------------------------------------------------
    // APPROVED HOUSEHOLDS PER PROGRAM (filters applied)
    // -------------------------------------------------------
    const distributionRows = asRows(
      await query(
        `
        WITH approved_program_households AS (${APPROVED_PAIRS_SQL})

        SELECT
          p.program_id,
          p.program_name,
          COUNT(DISTINCT h.household_id)::int AS approved_households
        FROM assistance_programs p
        LEFT JOIN approved_program_households aph
          ON aph.program_id = p.program_id
        LEFT JOIN households h
          ON h.household_id = aph.household_id
          ${householdJoinConditions}
        GROUP BY p.program_id, p.program_name
        ORDER BY approved_households DESC, p.program_name ASC
        `,
        values
      )
    );

    const distribution = distributionRows.map((row) => ({
      program_id: row.program_id,
      program_name: row.program_name,
      approved_households: Number(row.approved_households || 0),
    }));

    // -------------------------------------------------------
    // DISTINCT APPROVED HOUSEHOLDS (regular + calamity)
    // -------------------------------------------------------
    const approvedRows = asRows(
      await query(
        `
        WITH approved_households AS (
          SELECT DISTINCT household_id
          FROM (${APPROVED_PAIRS_SQL}) pairs
        )
        SELECT COUNT(DISTINCT h.household_id)::int AS total
        FROM approved_households ah
        INNER JOIN households h
          ON h.household_id = ah.household_id
        ${householdWhere}
        `,
        values
      )
    );

    const approved_household_count = Number(approvedRows[0]?.total || 0);

    // -------------------------------------------------------
    // HIGHLY VULNERABLE
    // -------------------------------------------------------
    const highly_vulnerable = by_vulnerability
      .filter((row) =>
        String(row.vulnerability).toLowerCase().includes('high')
      )
      .reduce((sum, row) => sum + row.n, 0);

    const pct = (part) =>
      total_households > 0
        ? Number(((part / total_households) * 100).toFixed(2))
        : 0;

    const analytics = {
      total_households,
      submitted_household_count,
      by_purok,
      by_vulnerability,
      distribution,
      approved_household_count,
      highly_vulnerable,
      validation_records: [],
      rejected_count,
      decided_household_count: approved_household_count + rejected_count,
      approval_rate: pct(approved_household_count),

      // Share of households that have submitted an application.
      // (The page shows "X of Y households submitted".)
      application_coverage: pct(submitted_household_count),

      // Kept for any other page that reads it: approved share.
      coverage: pct(approved_household_count),
    };

    res.json({ ...analytics, analytics });
  } catch (error) {
    console.error('Analytics error:', error);

    res.status(500).json({
      message: 'Failed to generate analytics.',
      error: error.message,
    });
  }
});

module.exports = router;