const express = require('express');
const router = express.Router();

const multer = require('multer');
const { randomUUID } = require('crypto');
const { createClient } = require('@supabase/supabase-js');

const { query } = require('../db');
const {
  auth,
  requireRole,
  logActivity,
} = require('../middleware/auth');
const { predictHousehold } = require('../services/ml');

const OCCUPATIONS_WITH_DETAILS = [
  'Self-employed',
  'Government',
  'Private',
];

/* ------------------------------------------------------------------
 * Allowed household fields
 * ------------------------------------------------------------------ */
const HOUSEHOLD_FIELDS = [
  'household_head_name',
  'surname',
  'given_name',
  'middle_name',
  'family_position',
  'family_number',
  'address',
  'purok',
  'residence',
  'length_residency',
  'household_status',
  'sex',
  'age',
  'birthday',
  'birth_place',
  'blood_type',
  'civil_status',
  'disability_present',
  'disability_details',
  'highest_education',
  'occupation',
  'occupation_details',
  'contact_number',
  'religion',
  'ethnicity',
  'business',
  'monthly_income',
  'with_electricity',
  'sanitary_toilet',
  'potable_water_supply',
  'four_ps_member',
  'house_owner',
  'renter',
  'sharer',
  'caretaker',
  'consent',
];

/* ------------------------------------------------------------------
 * Allowed household member fields
 * ------------------------------------------------------------------ */
const MEMBER_FIELDS = [
  'relationship_hh',
  'full_name',
  'birthday',
  'age',
  'sex',
  'civil_status',
  'education_attainment',
  'occupation',
  'occupation_details',
  'disability_present',
  'monthly_income',
];

/* ------------------------------------------------------------------
 * Generic helpers
 * ------------------------------------------------------------------ */

function pick(body, allowedFields) {
  const result = {};

  for (const field of allowedFields) {
    if (body[field] !== undefined) {
      result[field] = body[field];
    }
  }

  return result;
}

// Blank optional inputs become NULL rather than invalid empty
// dates, numbers or database values.
function normalizeEmptyStrings(data) {
  for (const key of Object.keys(data)) {
    if (data[key] === '') {
      data[key] = null;
    }
  }

  return data;
}

function calcAge(birthday) {
  if (!birthday) return null;

  const [y, m, d] = String(birthday)
    .slice(0, 10)
    .split('-')
    .map(Number);

  if (!y || !m || !d) return null;

  const today = new Date();
  let age = today.getFullYear() - y;

  if (
    today.getMonth() + 1 < m ||
    (today.getMonth() + 1 === m && today.getDate() < d)
  ) {
    age--;
  }

  return age >= 0 && age <= 120 ? age : null;
}

// Age is always derived from the birthday on the server.
function withAge(data) {
  if (data.birthday !== undefined) {
    data.age = calcAge(data.birthday);
  }

  return data;
}

/* ------------------------------------------------------------------
 * household_members.disability_present
 *
 * The frontend sends 'Yes' / 'No'. The column may be boolean or text,
 * so the column type is read once and the value converted to match.
 * ------------------------------------------------------------------ */
let memberDisabilityType = null;

async function getMemberDisabilityType() {
  if (memberDisabilityType) return memberDisabilityType;

  try {
    const rows = await query(
      `
        SELECT data_type
        FROM information_schema.columns
        WHERE table_name = 'household_members'
          AND column_name = 'disability_present'
        LIMIT 1
      `
    );

    memberDisabilityType =
      rows[0]?.data_type === 'boolean' ? 'boolean' : 'text';
  } catch (error) {
    console.error('Could not read disability_present type:', error);
    return 'text'; // Not cached, so the next request tries again.
  }

  return memberDisabilityType;
}

async function normalizeDisability(data) {
  if (data.disability_present === undefined) return data;

  const text = String(data.disability_present ?? '')
    .trim()
    .toLowerCase();

  let answer = null;

  if (['yes', 'y', 'true', '1'].includes(text)) answer = true;
  else if (['no', 'n', 'false', '0'].includes(text)) answer = false;

  if (answer === null) {
    data.disability_present = null;
  } else if ((await getMemberDisabilityType()) === 'boolean') {
    data.disability_present = answer;
  } else {
    data.disability_present = answer ? 'Yes' : 'No';
  }

  return data;
}

/* ------------------------------------------------------------------
 * Occupation rules
 *
 * No occupation, or one without details, is stored with the details
 * value 'None' (households and members behave the same).
 * ------------------------------------------------------------------ */
function normalizeOccupation(data) {
  const occupation = String(data.occupation || '').trim();

  if (!occupation) {
    data.occupation = null;
    data.occupation_details = 'None';
    return data;
  }

  data.occupation = occupation;

  if (OCCUPATIONS_WITH_DETAILS.includes(occupation)) {
    const details = String(data.occupation_details || '').trim();

    if (!details || details === 'None') {
      throw new Error(
        `Occupation details are required for ${occupation}.`
      );
    }

    data.occupation_details = details;
  } else {
    data.occupation_details = 'None';
  }

  return data;
}

// Same rules, but accepts existing values for partial updates.
function normalizeMemberOccupation(data, existing = {}) {
  return normalizeOccupation({ ...existing, ...data });
}

function prepareHouseholdName(data) {
  const parts = [data.given_name, data.middle_name, data.surname]
    .map((value) => String(value || '').trim())
    .filter(Boolean);

  if (!data.household_head_name && parts.length) {
    data.household_head_name = parts.join(' ');
  }

  return data;
}

function normalizeHouseholdStatus(data, isCreate = false) {
  if (data.household_status === undefined && isCreate) {
    data.household_status = 'Active';
  }

  if (data.household_status === undefined) {
    return data;
  }

  const status = String(data.household_status || 'Active').trim();

  if (!['Active', 'Inactive'].includes(status)) {
    throw new Error('Household status must be Active or Inactive.');
  }

  data.household_status = status;

  return data;
}

/* ------------------------------------------------------------------
 * Generic safe update helper
 * Column names come exclusively from fixed allowlists.
 * ------------------------------------------------------------------ */
async function updateById(table, idColumn, id, data, allowedFields) {
  const safeData = pick(data, allowedFields);
  const keys = Object.keys(safeData);

  if (!keys.length) {
    return null;
  }

  const params = keys.map((key) => safeData[key]);
  params.push(id);

  const sets = keys
    .map((key, index) => `${key} = $${index + 1}`)
    .join(', ');

  const rows = await query(
    `
      UPDATE ${table}
      SET ${sets}
      WHERE ${idColumn} = $${params.length}
      RETURNING *
    `,
    params
  );

  return rows[0] || null;
}

/* ------------------------------------------------------------------
 * ML prediction
 * ------------------------------------------------------------------ */
async function householdHasIncomeProofImages(householdId) {
  const rows = await query(
    `
      SELECT 1
      FROM household_income_proofs
      WHERE household_id = $1
      LIMIT 1
    `,
    [householdId]
  );

  return rows.length > 0;
}

function applyIncomeProofGate(
  prediction,
  hasIncomeProof,
  householdStatus = 'Active'
) {
  const isActive =
    String(householdStatus || 'Active').toLowerCase() === 'active';

  return {
    ...prediction,
    suggested_programs:
      isActive && Boolean(hasIncomeProof)
        ? Array.isArray(prediction?.suggested_programs)
          ? prediction.suggested_programs
          : []
        : [],
  };
}

async function refreshHouseholdPrediction(householdId) {
  console.log('[PREDICT] Step 1: Fetching household:', householdId);

  try {
    const rows = await query(
      `
        SELECT *
        FROM households
        WHERE household_id = $1
        LIMIT 1
      `,
      [householdId]
    );

    if (!rows.length) {
      throw new Error('Household not found.');
    }

    console.log('[PREDICT] Step 2: Household fetched. Calling ML service.');

    const household = rows[0];
    const rawPrediction = await predictHousehold(household);
    const hasIncomeProof = await householdHasIncomeProofImages(householdId);

    const prediction = applyIncomeProofGate(
      rawPrediction,
      hasIncomeProof,
      household.household_status
    );

    console.log('[PREDICT] Step 3: ML prediction received:', {
  vulnerability: prediction.vulnerability,
  probabilities: prediction.probabilities,
  rf_vulnerability: prediction.rf_vulnerability,
  rf_vulnerability_prob: prediction.rf_vulnerability_prob,
  suggested_programs: prediction.suggested_programs,
});

    const suggestedPrograms = Array.isArray(prediction.suggested_programs)
      ? prediction.suggested_programs
      : [];

    const updatedRows = await query(
  `
    UPDATE households
    SET
      vulnerability = $1,
      probabilities = $2,
      suggested_programs = $3,
      rf_vulnerability = $4,
      rf_vulnerability_prob = $5
    WHERE household_id = $6
    RETURNING *
  `,
  [
    prediction.vulnerability ?? null,
    prediction.probabilities ?? null,
    suggestedPrograms,
    prediction.rf_vulnerability ?? null,
    prediction.rf_vulnerability_prob ?? null,
    householdId,
  ]
);

    if (!updatedRows.length) {
      throw new Error(
        'Prediction was generated but household update returned no rows.'
      );
    }

    console.log('[PREDICT] Step 4: Prediction saved successfully.');

    return prediction;
  } catch (error) {
    console.error('[PREDICT] REFRESH FAILED:', {
      householdId,
      message: error.message,
      code: error.code,
      detail: error.detail,
      hint: error.hint,
      stack: error.stack,
    });

    throw error;
  }
}

/* ------------------------------------------------------------------
 * Authentication
 * ------------------------------------------------------------------ */
router.use(auth);

/* ------------------------------------------------------------------
 * HOUSEHOLD INCOME-PROOF IMAGE UPLOADS
 * Files live in a private bucket; one metadata row per image.
 * ------------------------------------------------------------------ */
const INCOME_PROOF_BUCKET = 'income-proofs';
const INCOME_PROOF_MAX_FILES = 5;
const INCOME_PROOF_MAX_FILE_SIZE = 5 * 1024 * 1024;
const INCOME_PROOF_SIGNED_URL_EXPIRY = 3600;

const INCOME_PROOF_TYPES = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

let incomeProofSupabaseAdmin = null;

function getIncomeProofSupabaseAdmin() {
  if (incomeProofSupabaseAdmin) {
    return incomeProofSupabaseAdmin;
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured on the backend.'
    );
  }

  incomeProofSupabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return incomeProofSupabaseAdmin;
}

const incomeProofUpload = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: INCOME_PROOF_MAX_FILE_SIZE,
    files: INCOME_PROOF_MAX_FILES,
  },

  fileFilter: (_req, file, callback) => {
    if (!INCOME_PROOF_TYPES.has(file.mimetype)) {
      return callback(
        new Error('Only JPG, PNG, and WEBP images are allowed.')
      );
    }

    callback(null, true);
  },
});

function handleIncomeProofUpload(req, res, next) {
  incomeProofUpload.array('files', INCOME_PROOF_MAX_FILES)(
    req,
    res,
    (error) => {
      if (!error) {
        return next();
      }

      let message = error.message || 'Unable to process uploaded images.';

      if (error.code === 'LIMIT_FILE_SIZE') {
        message = 'Each image must be 5 MB or smaller.';
      }

      if (
        error.code === 'LIMIT_FILE_COUNT' ||
        error.code === 'LIMIT_UNEXPECTED_FILE'
      ) {
        message = `You can upload up to ${INCOME_PROOF_MAX_FILES} images at a time.`;
      }

      return res.status(400).json({ error: message });
    }
  );
}

async function createIncomeProofImage(supabaseAdmin, path, metadata = {}) {
  const { data, error } = await supabaseAdmin.storage
    .from(INCOME_PROOF_BUCKET)
    .createSignedUrl(path, INCOME_PROOF_SIGNED_URL_EXPIRY);

  if (error) throw error;

  return {
    id: metadata.id || null,
    path,
    url: data.signedUrl,
    name: path.split('/').pop(),
    uploaded_at: metadata.uploaded_at || null,
  };
}

router.post(
  '/:householdId/income-proofs',
  requireRole('admin', 'staff'),
  handleIncomeProofUpload,
  async (req, res) => {
    const { householdId } = req.params;
    const files = req.files || [];
    const uploadedPaths = [];

    try {
      if (!files.length) {
        return res.status(400).json({
          error: 'Select at least one household income-proof image.',
        });
      }

      const householdRows = await query(
        `SELECT household_id FROM households WHERE household_id = $1 LIMIT 1`,
        [householdId]
      );

      if (!householdRows.length) {
        return res.status(404).json({ error: 'Household not found.' });
      }

      // Total images per household are capped at the same limit.
      const existing = await query(
        `SELECT COUNT(*)::int AS count FROM household_income_proofs WHERE household_id = $1`,
        [householdId]
      );

      if (
        Number(existing[0]?.count || 0) + files.length >
        INCOME_PROOF_MAX_FILES
      ) {
        return res.status(400).json({
          error: `A household can have at most ${INCOME_PROOF_MAX_FILES} income-proof images.`,
        });
      }

      const supabaseAdmin = getIncomeProofSupabaseAdmin();

      for (const file of files) {
        const extension = INCOME_PROOF_TYPES.get(file.mimetype);

        if (!extension) throw new Error('Unsupported image type.');

        const path = `${householdId}/${randomUUID()}.${extension}`;

        const { error: uploadError } = await supabaseAdmin.storage
          .from(INCOME_PROOF_BUCKET)
          .upload(path, file.buffer, {
            contentType: file.mimetype,
            cacheControl: '3600',
            upsert: false,
          });

        if (uploadError) throw uploadError;

        uploadedPaths.push(path);
      }

      const insertedRows = [];

      for (const path of uploadedPaths) {
        const rows = await query(
          `INSERT INTO household_income_proofs (household_id, image_path)
           VALUES ($1, $2)
           RETURNING id, household_id, image_path, uploaded_at`,
          [householdId, path]
        );

        insertedRows.push(rows[0]);
      }

      const images = await Promise.all(
        insertedRows.map((row) =>
          createIncomeProofImage(supabaseAdmin, row.image_path, {
            id: row.id,
            uploaded_at: row.uploaded_at,
          })
        )
      );

      let predictionRefreshed = true;

      try {
        await refreshHouseholdPrediction(householdId);
      } catch (predictionError) {
        predictionRefreshed = false;
        console.error(
          'Income proof uploaded, but prediction refresh failed:',
          predictionError
        );
      }

      return res.status(201).json({
        success: true,
        message: 'Household income-proof images uploaded successfully.',
        images,
        prediction_refreshed: predictionRefreshed,
      });
    } catch (error) {
      if (uploadedPaths.length) {
        try {
          await query(
            `DELETE FROM household_income_proofs
             WHERE household_id = $1 AND image_path = ANY($2::text[])`,
            [householdId, uploadedPaths]
          );
        } catch (cleanupError) {
          console.error('Income-proof metadata cleanup failed:', cleanupError);
        }

        try {
          await getIncomeProofSupabaseAdmin()
            .storage.from(INCOME_PROOF_BUCKET)
            .remove(uploadedPaths);
        } catch (cleanupError) {
          console.error('Income-proof Storage cleanup failed:', cleanupError);
        }
      }

      console.error('Household income-proof upload failed:', error);

      return res.status(500).json({
        error:
          error.message || 'Failed to upload household income-proof images.',
      });
    }
  }
);

router.get(
  '/:householdId/income-proofs',
  requireRole('admin', 'captain', 'staff'),
  async (req, res) => {
    try {
      const { householdId } = req.params;

      const households = await query(
        `SELECT household_id FROM households WHERE household_id = $1 LIMIT 1`,
        [householdId]
      );

      if (!households.length) {
        return res.status(404).json({ error: 'Household not found.' });
      }

      const proofs = await query(
        `SELECT id, image_path, uploaded_at
         FROM household_income_proofs
         WHERE household_id = $1
         ORDER BY uploaded_at ASC`,
        [householdId]
      );

      const admin = getIncomeProofSupabaseAdmin();

      const images = await Promise.all(
        proofs.map(async (row) => {
          try {
            return await createIncomeProofImage(admin, row.image_path, {
              id: row.id,
              uploaded_at: row.uploaded_at,
            });
          } catch (error) {
            console.error(
              'Unable to generate income-proof URL:',
              row.image_path,
              error.message
            );
            return null;
          }
        })
      );

      return res.json({ images: images.filter(Boolean) });
    } catch (error) {
      console.error('Household income-proof retrieval failed:', error);

      return res.status(500).json({
        error:
          error.message || 'Failed to retrieve household income-proof images.',
      });
    }
  }
);

router.delete(
  '/:householdId/income-proofs',
  requireRole('admin', 'staff'),
  async (req, res) => {
    const { householdId } = req.params;
    const { path } = req.body || {};

    try {
      if (
        typeof path !== 'string' ||
        !path.trim() ||
        !path.startsWith(`${householdId}/`)
      ) {
        return res.status(400).json({ error: 'Invalid income-proof image path.' });
      }

      const proofRows = await query(
        `SELECT id, image_path
         FROM household_income_proofs
         WHERE household_id = $1 AND image_path = $2
         LIMIT 1`,
        [householdId, path]
      );

      if (!proofRows.length) {
        return res.status(404).json({ error: 'Income-proof image not found.' });
      }

      const proof = proofRows[0];

      await query(`DELETE FROM household_income_proofs WHERE id = $1`, [
        proof.id,
      ]);

      const { error: deleteError } = await getIncomeProofSupabaseAdmin()
        .storage.from(INCOME_PROOF_BUCKET)
        .remove([path]);

      if (deleteError) {
        // Restore the metadata row so database and Storage stay in sync.
        await query(
          `INSERT INTO household_income_proofs (id, household_id, image_path)
           VALUES ($1, $2, $3)
           ON CONFLICT (household_id, image_path) DO NOTHING`,
          [proof.id, householdId, path]
        );

        throw deleteError;
      }

      const counts = await query(
        `SELECT COUNT(*)::int AS count
         FROM household_income_proofs
         WHERE household_id = $1`,
        [householdId]
      );

      const remainingImages = Number(counts[0]?.count || 0);
      let predictionRefreshed = true;

      if (!remainingImages) {
        await query(
          `UPDATE households
           SET suggested_programs = ARRAY[]::text[]
           WHERE household_id = $1`,
          [householdId]
        );
      } else {
        try {
          await refreshHouseholdPrediction(householdId);
        } catch (predictionError) {
          predictionRefreshed = false;
          console.error(
            'Image deleted, but prediction refresh failed:',
            predictionError
          );
        }
      }

      return res.json({
        success: true,
        message: 'Income-proof image deleted successfully.',
        remaining_images: remainingImages,
        prediction_refreshed: predictionRefreshed,
      });
    } catch (error) {
      console.error('Household income-proof deletion failed:', error);

      return res.status(500).json({
        error:
          error.message || 'Failed to delete household income-proof image.',
      });
    }
  }
);

/* ------------------------------------------------------------------
 * REFRESH HOUSEHOLD ML PREDICTION
 * ------------------------------------------------------------------ */
router.post(
  '/:id/predict',
  requireRole('admin', 'captain', 'staff'),
  async (req, res) => {
    const { id } = req.params;

    try {
      const prediction = await refreshHouseholdPrediction(id);

      try {
        await logActivity(
          req,
          'REFRESH_HOUSEHOLD_PREDICTION',
          `Refreshed ML prediction for household ${id}.`
        );
      } catch (activityError) {
        // The prediction is already saved; do not report it as failed.
        console.error('[PREDICT ROUTE] Activity log failed:', {
          message: activityError.message,
          code: activityError.code,
          detail: activityError.detail,
        });
      }

      const rows = await query(
        `
          SELECT
  household_id,
  vulnerability,
  probabilities,
  suggested_programs,
  rf_vulnerability,
  rf_vulnerability_prob
FROM households
          WHERE household_id = $1
          LIMIT 1
        `,
        [id]
      );

      if (!rows.length) {
        return res.status(404).json({
          success: false,
          error: 'Household not found after prediction.',
        });
      }

      return res.json({
        success: true,
        message: 'Household prediction refreshed successfully.',
        household: rows[0],
        prediction,
      });
    } catch (error) {
      console.error('[PREDICT ROUTE] FAILED:', {
        householdId: id,
        message: error.message,
        code: error.code,
        detail: error.detail,
        hint: error.hint,
        stack: error.stack,
      });

      return res.status(500).json({
        success: false,
        error: 'Failed to refresh household prediction.',
        details: error.message,
      });
    }
  }
);

/* ------------------------------------------------------------------
 * GET HOUSEHOLD MEMBERS
 * ------------------------------------------------------------------ */
router.get('/:id/members', async (req, res) => {
  try {
    const { id } = req.params;

    const householdRows = await query(
      `SELECT household_id FROM households WHERE household_id = $1 LIMIT 1`,
      [id]
    );

    if (!householdRows.length) {
      return res.status(404).json({ error: 'Household not found.' });
    }

    const members = await query(
      `
        SELECT *
        FROM household_members
        WHERE household_id = $1
        ORDER BY full_name ASC
      `,
      [id]
    );

    return res.status(200).json({
      members,
      count: members.length,
    });
  } catch (error) {
    console.error('GET /households/:id/members error:', error);

    return res.status(500).json({
      error: 'Failed to load household members.',
    });
  }
});

/* ------------------------------------------------------------------
 * GET ALL HOUSEHOLDS
 * ------------------------------------------------------------------ */

/* ------------------------------------------------------------------
 * GET ALL HOUSEHOLDS
 * Includes income-proof status from household_income_proofs.
 * This allows the Assistance Programs frontend to detect uploaded
 * proof images without exposing private Storage paths.
 * ------------------------------------------------------------------ */
router.get('/', async (req, res) => {
  try {
    const { validation_status, purok, q } = req.query;

    const conditions = [];
    const params = [];

    if (validation_status) {
      params.push(validation_status);
      conditions.push(`h.validation_status = $${params.length}`);
    }

    if (purok) {
      params.push(`%${purok}%`);
      conditions.push(`h.purok ILIKE $${params.length}`);
    }

    if (q) {
      params.push(`%${q}%`);

      conditions.push(`
        (
          h.household_head_name ILIKE $${params.length}
          OR h.surname ILIKE $${params.length}
          OR h.address ILIKE $${params.length}
        )
      `);
    }

    const rows = await query(
      `
        SELECT
          h.*,
          u.full_name AS encoded_by,

          EXISTS (
            SELECT 1
            FROM household_income_proofs hip
            WHERE hip.household_id = h.household_id
          ) AS has_income_proof,

          (
            SELECT COUNT(*)::int
            FROM household_income_proofs hip
            WHERE hip.household_id = h.household_id
          ) AS income_proof_count

        FROM households h

        LEFT JOIN users u
          ON u.user_id = h.user_id

        ${conditions.length
          ? `WHERE ${conditions.join(' AND ')}`
          : ''}

        ORDER BY h.created_at DESC
      `,
      params
    );

    return res.json({
      households: rows,
      count: rows.length,
    });
  } catch (error) {
    console.error('GET /households error:', error);

    return res.status(500).json({
      error: 'Failed to load household records.',
      details:
        process.env.NODE_ENV === 'development'
          ? error.message
          : undefined,
    });
  }
});

/* ------------------------------------------------------------------
 * CHECK FOR DUPLICATE HOUSEHOLD
 * ------------------------------------------------------------------ */
router.post('/check-duplicate', async (req, res) => {
  try {
    const {
      surname,
      given_name,
      middle_name,
      address,
      purok,
      exclude_household_id,
    } = req.body || {};

    if (
      !String(surname || '').trim() ||
      !String(given_name || '').trim() ||
      !String(address || '').trim() ||
      !String(purok || '').trim()
    ) {
      return res.status(400).json({
        error: 'Surname, given name, address, and Purok are required.',
      });
    }

    const result = await query(
      `
        SELECT household_id
        FROM households
        WHERE LOWER(TRIM(COALESCE(surname, ''))) = LOWER(TRIM($1))
          AND LOWER(TRIM(COALESCE(given_name, ''))) = LOWER(TRIM($2))
          AND LOWER(TRIM(COALESCE(middle_name, ''))) = LOWER(TRIM($3))
          AND LOWER(TRIM(COALESCE(address, ''))) = LOWER(TRIM($4))
          AND LOWER(TRIM(COALESCE(purok, ''))) = LOWER(TRIM($5))
          AND (
            $6::text IS NULL
            OR household_id::text <> $6::text
          )
        LIMIT 1
      `,
      [
        String(surname).trim(),
        String(given_name).trim(),
        String(middle_name || '').trim(),
        String(address).trim(),
        String(purok).trim(),
        exclude_household_id || null,
      ]
    );

    return res.json({
      duplicate: result.length > 0,
      household_id: result.length > 0 ? result[0].household_id : null,
    });
  } catch (error) {
    console.error('Duplicate household check failed:', error);

    return res.status(500).json({
      error: 'Unable to check for duplicate household.',
    });
  }
});

/* ------------------------------------------------------------------
 * GET SINGLE HOUSEHOLD AND MEMBERS
 * ------------------------------------------------------------------ */
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const households = await query(
      `
        SELECT *
        FROM households
        WHERE household_id = $1
        LIMIT 1
      `,
      [id]
    );

    if (!households.length) {
      return res.status(404).json({ error: 'Household not found.' });
    }

    const members = await query(
      `
        SELECT *
        FROM household_members
        WHERE household_id = $1
        ORDER BY full_name ASC
      `,
      [id]
    );

    return res.status(200).json({
      household: households[0],
      members,
    });
  } catch (error) {
    console.error('GET /households/:id error:', error);

    return res.status(500).json({
      error: 'Failed to load household details.',
      details:
        process.env.NODE_ENV === 'development' ? error.message : undefined,
    });
  }
});

/* ------------------------------------------------------------------
 * CREATE HOUSEHOLD
 * ------------------------------------------------------------------ */
router.post('/', requireRole('admin', 'staff'), async (req, res) => {
  try {
    let data = pick(req.body || {}, HOUSEHOLD_FIELDS);

    data = normalizeEmptyStrings(data);
    data = prepareHouseholdName(data);
    data = withAge(data);

    try {
      data = normalizeHouseholdStatus(data, true);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }

    if (!data.household_head_name || !data.address) {
      return res.status(400).json({
        error: 'Household head name and address are required.',
      });
    }

    try {
      normalizeOccupation(data);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }

    const keys = Object.keys(data);

    const userId =
      req.user?.users || req.user?.user_id || req.user?.sub;

    if (!userId) {
      return res.status(401).json({
        error: 'Authenticated user ID is missing.',
      });
    }

    const params = [userId, ...keys.map((key) => data[key])];
    const columns = keys.join(', ');
    const placeholders = keys
      .map((key, index) => `$${index + 2}`)
      .join(', ');

    const rows = await query(
      `
        INSERT INTO households (
          user_id,
          ${columns}
        )
        VALUES (
          $1,
          ${placeholders}
        )
        RETURNING *
      `,
      params
    );

    const household = rows[0];

    await logActivity(
      req,
      'ENCODE_HOUSEHOLD',
      `Encoded household "${household.household_head_name}".`
    );

    // Run ML prediction without automatically validating the household.
    try {
      await refreshHouseholdPrediction(household.household_id);
    } catch (mlError) {
      console.error('Household created, but ML prediction failed:', mlError);
    }

    const updated = await query(
      `SELECT * FROM households WHERE household_id = $1`,
      [household.household_id]
    );

    res.status(201).json({ household: updated[0] });
  } catch (error) {
    console.error('POST /households error:', error);

    res.status(500).json({
      error: error.message || 'Failed to create household.',
    });
  }
});

/* ------------------------------------------------------------------
 * UPDATE HOUSEHOLD
 * ------------------------------------------------------------------ */
router.put('/:id', requireRole('admin', 'staff'), async (req, res) => {
  try {
    let data = pick(req.body || {}, HOUSEHOLD_FIELDS);

    data = normalizeEmptyStrings(data);
    data = withAge(data);

    try {
      data = normalizeHouseholdStatus(data, false);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }

    const existingRows = await query(
      `
        SELECT
          household_head_name,
          given_name,
          middle_name,
          surname,
          occupation,
          occupation_details
        FROM households
        WHERE household_id = $1
        LIMIT 1
      `,
      [req.params.id]
    );

    if (!existingRows.length) {
      return res.status(404).json({ error: 'Household not found.' });
    }

    const existing = existingRows[0];

    // Rebuild the head name when any name part changes.
    if (
      data.given_name !== undefined ||
      data.middle_name !== undefined ||
      data.surname !== undefined
    ) {
      const mergedName = { ...existing, ...data };

      data.household_head_name = [
        mergedName.given_name,
        mergedName.middle_name,
        mergedName.surname,
      ]
        .map((value) => String(value || '').trim())
        .filter(Boolean)
        .join(' ');
    }

    if (!Object.keys(data).length) {
      return res.status(400).json({ error: 'Nothing to update.' });
    }

    // Preserve occupation details during unrelated updates and
    // validate the merged occupation when either field changes.
    if (
      data.occupation !== undefined ||
      data.occupation_details !== undefined
    ) {
      const merged = {
        occupation: existing.occupation,
        occupation_details: existing.occupation_details,
        ...data,
      };

      try {
        normalizeOccupation(merged);
      } catch (error) {
        return res.status(400).json({ error: error.message });
      }

      data.occupation = merged.occupation;
      data.occupation_details = merged.occupation_details;
    }

    const household = await updateById(
      'households',
      'household_id',
      req.params.id,
      data,
      HOUSEHOLD_FIELDS
    );

    if (!household) {
      return res.status(404).json({ error: 'Household not found.' });
    }

    await logActivity(
      req,
      'UPDATE_HOUSEHOLD',
      `Updated household "${household.household_head_name}".`
    );

    // Refresh the prediction; never change validation status here.
    try {
      await refreshHouseholdPrediction(req.params.id);
    } catch (mlError) {
      console.error('Household updated, but ML prediction failed:', mlError);
    }

    const updated = await query(
      `SELECT * FROM households WHERE household_id = $1`,
      [req.params.id]
    );

    res.json({ household: updated[0] });
  } catch (error) {
    console.error('PUT /households/:id error:', error);

    res.status(500).json({
      error: error.message || 'Failed to update household.',
    });
  }
});

/* ------------------------------------------------------------------
 * ADD HOUSEHOLD MEMBER
 * ------------------------------------------------------------------ */
router.post('/:id/members', requireRole('admin', 'staff'), async (req, res) => {
  try {
    const householdRows = await query(
      `SELECT household_id FROM households WHERE household_id = $1`,
      [req.params.id]
    );

    if (!householdRows.length) {
      return res.status(404).json({ error: 'Household not found.' });
    }

    let data = pick(req.body || {}, MEMBER_FIELDS);

    data = normalizeEmptyStrings(data);
    data = withAge(data);
    data = await normalizeDisability(data);

    if (!data.full_name) {
      return res.status(400).json({
        error: 'Member full name is required.',
      });
    }

    try {
      data = normalizeMemberOccupation(data);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }

    // Only allow-listed columns can reach the query.
    data = pick(data, MEMBER_FIELDS);

    const keys = Object.keys(data);
    const params = [req.params.id, ...keys.map((key) => data[key])];
    const placeholders = keys
      .map((key, index) => `$${index + 2}`)
      .join(', ');

    const rows = await query(
      `
        INSERT INTO household_members (
          household_id,
          ${keys.join(', ')}
        )
        VALUES (
          $1,
          ${placeholders}
        )
        RETURNING *
      `,
      params
    );

    await logActivity(
      req,
      'ADD_MEMBER',
      `Added member "${rows[0].full_name}".`
    );

    try {
      await refreshHouseholdPrediction(req.params.id);
    } catch (mlError) {
      console.error('Member added, but ML prediction refresh failed:', mlError);
    }

    res.status(201).json({ member: rows[0] });
  } catch (error) {
    console.error('POST /households/:id/members error:', error);

    res.status(500).json({
      error: error.message || 'Failed to add household member.',
    });
  }
});

/* ------------------------------------------------------------------
 * UPDATE HOUSEHOLD MEMBER
 * ------------------------------------------------------------------ */
router.put('/members/:memberId', requireRole('admin', 'staff'), async (req, res) => {
  try {
    let data = pick(req.body || {}, MEMBER_FIELDS);

    data = normalizeEmptyStrings(data);
    data = withAge(data);
    data = await normalizeDisability(data);

    if (!Object.keys(data).length) {
      return res.status(400).json({ error: 'Nothing to update.' });
    }

    if (
      data.occupation !== undefined ||
      data.occupation_details !== undefined
    ) {
      const existingRows = await query(
        `
          SELECT occupation, occupation_details
          FROM household_members
          WHERE member_id = $1
        `,
        [req.params.memberId]
      );

      if (!existingRows.length) {
        return res.status(404).json({ error: 'Member not found.' });
      }

      try {
        const merged = normalizeMemberOccupation(data, existingRows[0]);

        data.occupation = merged.occupation;
        data.occupation_details = merged.occupation_details;
      } catch (error) {
        return res.status(400).json({ error: error.message });
      }
    }

    const member = await updateById(
      'household_members',
      'member_id',
      req.params.memberId,
      data,
      MEMBER_FIELDS
    );

    if (!member) {
      return res.status(404).json({ error: 'Member not found.' });
    }

    await logActivity(
      req,
      'UPDATE_MEMBER',
      `Updated member "${member.full_name}".`
    );

    try {
      await refreshHouseholdPrediction(member.household_id);
    } catch (mlError) {
      console.error(
        'Member updated, but ML prediction refresh failed:',
        mlError
      );
    }

    res.json({ member });
  } catch (error) {
    console.error('PUT /households/members/:memberId error:', error);

    res.status(500).json({
      error: error.message || 'Failed to update member.',
    });
  }
});

/* ------------------------------------------------------------------
 * DELETE HOUSEHOLD MEMBER
 * ------------------------------------------------------------------ */
router.delete('/members/:memberId', requireRole('admin', 'staff'), async (req, res) => {
  try {
    const rows = await query(
      `
        DELETE FROM household_members
        WHERE member_id = $1
        RETURNING full_name, household_id
      `,
      [req.params.memberId]
    );

    if (!rows.length) {
      return res.status(404).json({ error: 'Member not found.' });
    }

    const deletedMember = rows[0];

    await logActivity(
      req,
      'DELETE_MEMBER',
      `Removed member "${deletedMember.full_name}".`
    );

    try {
      await refreshHouseholdPrediction(deletedMember.household_id);
    } catch (mlError) {
      console.error(
        'Failed to refresh prediction after deleting member:',
        mlError
      );
    }

    res.json({ success: true });
  } catch (error) {
    console.error('DELETE /households/members/:memberId error:', error);

    res.status(500).json({
      error: error.message || 'Failed to delete member.',
    });
  }
});

module.exports = router;