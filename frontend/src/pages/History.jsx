import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Search,
  CheckCircle,
  XCircle,
  Clock,
  Eye,
  X,
  Users,
  FileText,
  RefreshCw,
} from 'lucide-react';
import { api } from '../lib/api';


function History() {
  const [history, setHistory] = useState([]);
  const [calamityHistory, setCalamityHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [expandedHousehold, setExpandedHousehold] = useState(null);
  const [selectedHousehold, setSelectedHousehold] = useState(null);
  const [error, setError] = useState('');

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize] = useState(10);

  const [sortBy, setSortBy] = useState('household_head_name');
  const [sortOrder, setSortOrder] = useState('asc');


  useEffect(() => {
    loadHistory();
  }, []);

  // ============================================================
  // LOAD HISTORY
  // GET /api/history
  // ============================================================
  const loadHistory = async () => {
  setLoading(true);
  setError('');

  try {
    const [historyResult, calamityResult] = await Promise.allSettled([
      api.get('/history/beneficiary-validation'),
      api.get('/calamity/approved-beneficiaries'),
    ]);

    // REGULAR BENEFICIARY RECORDS
    if (historyResult.status === 'fulfilled') {
      const response = historyResult.value;

      const records = Array.isArray(response)
        ? response
        : response?.data ||
          response?.rows ||
          response?.validations ||
          [];

      setHistory(Array.isArray(records) ? records : []);
    } else {
      console.error(
        'Failed to load regular beneficiary history:',
        historyResult.reason
      );
      setHistory([]);
    }

    // APPROVED CALAMITY BENEFICIARIES
    if (calamityResult.status === 'fulfilled') {
      const response = calamityResult.value;

      const records = Array.isArray(response)
        ? response
        : response?.calamity_beneficiaries ||
          response?.data ||
          response?.rows ||
          [];

      setCalamityHistory(Array.isArray(records) ? records : []);
    } else {
      console.error(
        'Failed to load calamity beneficiaries:',
        calamityResult.reason
      );
      setCalamityHistory([]);
    }

    if (
      historyResult.status === 'rejected' &&
      calamityResult.status === 'rejected'
    ) {
      setError('Failed to load beneficiary history. Please try again.');
    }
  } catch (err) {
    console.error('Failed to load history:', err);
    setError(err?.message || 'Failed to load beneficiary history.');
  } finally {
    setLoading(false);
  }
};

// ============================================================
// COMBINE REGULAR AND CALAMITY BENEFICIARY RECORDS
// PREVENT DUPLICATE CALAMITY RECORDS
// ============================================================
const combinedHistory = useMemo(() => {
  // Identify records that belong to the calamity workflow.
  const isCalamityRecord = (item) => {
    const type = String(
      item.record_type ||
      item.assistance_type ||
      item.program_type ||
      ''
    ).toLowerCase();

    const programName = String(
      item.program_name || ''
    ).toLowerCase();

    return (
      item.calamity_id != null ||
      type.includes('calamity') ||
      programName.includes('calamity') ||
      item.risk_level != null ||
      item.house_type != null ||
      item.roof_damage != null ||
      item.wall_damage != null ||
      item.flooding_level != null ||
      item.damage_risk != null
    );
  };

  // Keep only regular beneficiary records.
  const regularRecords = history
    .filter((item) => !isCalamityRecord(item))
    .map((item) => ({
      ...item,
      record_type: 'Regular',
      validation_id:
        item.validation_id ||
        `regular-${item.household_id}-${item.program_name}`,
      validation_status:
        item.validation_status || item.status || 'Pending',
    }));

  // Remove duplicate calamity records using calamity_id.
  const uniqueCalamityRecords = Array.from(
    new Map(
      calamityHistory.map((item, index) => [
        item.calamity_id || `calamity-${item.household_id}-${index}`,
        item,
      ])
    ).values()
  );

  const calamityRecords = uniqueCalamityRecords.map((item) => ({
    ...item,
    validation_id: `calamity-${item.calamity_id}`,
    validation_status: item.status || 'Approved',
    record_type: 'Calamity',

    remarks:
      item.rejection_reason ||
      (item.risk_level
        ? `Calamity assistance - Risk Level: ${item.risk_level}`
        : 'Calamity assistance'),

    description:
      item.description || 'Calamity assistance',
  }));

  return [...regularRecords, ...calamityRecords];
}, [history, calamityHistory]);
  // ============================================================
  // FILTER
  // ============================================================
  // ============================================================
// FILTER
// ============================================================
const filteredHistory = useMemo(() => {
  const searchText = search.toLowerCase().trim();

  return combinedHistory.filter((item) => {
    const status = String(
      item.validation_status || ''
    ).toLowerCase();

    const matchesStatus =
      statusFilter === 'All' ||
      status === statusFilter.toLowerCase();

    const matchesSearch =
      !searchText ||
      String(item.household_head_name || '')
        .toLowerCase()
        .includes(searchText) ||
      String(item.purok || '')
        .toLowerCase()
        .includes(searchText) ||
      String(item.address || '')
        .toLowerCase()
        .includes(searchText) ||
      String(item.program_name || '')
        .toLowerCase()
        .includes(searchText);

    return matchesStatus && matchesSearch;
  });
}, [combinedHistory, statusFilter, search]);

  // ============================================================
  // GROUP BY HOUSEHOLD
  // ============================================================
  const groupedHouseholds = useMemo(() => {
    const groups = {};

    filteredHistory.forEach((item) => {
      const householdId = item.household_id;

      if (!householdId) return;

      if (!groups[householdId]) {
        groups[householdId] = {
          household_id: householdId,
          household_head_name:
            item.household_head_name,
          purok: item.purok,
          address: item.address,
          vulnerability: item.vulnerability,
          programs: [],
        };
      }

      groups[householdId].programs.push(item);
    });

    return Object.values(groups);
  }, [filteredHistory]);


  const groupedCalamityHouseholds = useMemo(() => {
  const groups = {};

  calamityHistory.forEach((item) => {
    const householdId = item.household_id;

    if (!householdId) return;

    if (!groups[householdId]) {
      groups[householdId] = {
        household_id: householdId,
        household_head_name: item.household_head_name,
        purok: item.purok,
        address: item.address,
        vulnerability: item.vulnerability || '—',
        programs: [],
      };
    }

    groups[householdId].programs.push(item);
  });

  return Object.values(groups);
}, [calamityHistory]);



  // ============================================================
  // STATUS HELPERS
  // ============================================================
  const getStatusStyle = (status) => {
    switch (String(status).toLowerCase()) {
      case 'approved':
        return 'bg-green-100 text-green-700 border-green-200';

      case 'rejected':
        return 'bg-red-100 text-red-700 border-red-200';

      case 'pending':
        return 'bg-yellow-100 text-yellow-700 border-yellow-200';

      default:
        return 'bg-gray-100 text-gray-700 border-gray-200';
    }
  };

  const getStatusIcon = (status) => {
    switch (String(status).toLowerCase()) {
      case 'approved':
        return <CheckCircle size={18} />;

      case 'rejected':
        return <XCircle size={18} />;

      default:
        return <Clock size={18} />;
    }
  };

  // ============================================================
  // DATE
  // ============================================================
  const formatDate = (date) => {
    if (!date) return '—';

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
      return '—';
    }

    return parsedDate.toLocaleString('en-PH', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  // ============================================================
  // DECISION DATE
  // ============================================================
const getDecisionDate = (program) => {
  return (
    program.approved_at ||
    program.approval_date ||
    program.decided_at ||
    program.submitted_at
  );
};

// ============================================================
// SORT HOUSEHOLDS
// ============================================================
const sortedHouseholds = useMemo(() => {
  const getSortValue = (household) => {
    switch (sortBy) {
      case 'purok':
        return String(household.purok || '').toLowerCase();

      case 'vulnerability':
        return String(household.vulnerability || '').toLowerCase();

      case 'programs':
        return household.programs.length;

      case 'latest_decision':
        return Math.max(
          ...household.programs.map((program) => {
            const date = getDecisionDate(program);
            const timestamp = date ? new Date(date).getTime() : 0;

            return Number.isNaN(timestamp) ? 0 : timestamp;
          }),
          0
        );

      case 'household_head_name':
      default:
        return String(
          household.household_head_name || ''
        ).toLowerCase();
    }
  };

  return [...groupedHouseholds].sort((a, b) => {
    const valueA = getSortValue(a);
    const valueB = getSortValue(b);

    let comparison = 0;

    if (typeof valueA === 'number' && typeof valueB === 'number') {
      comparison = valueA - valueB;
    } else {
      comparison = String(valueA).localeCompare(String(valueB));
    }

    return sortOrder === 'asc'
      ? comparison
      : -comparison;
  });
}, [groupedHouseholds, sortBy, sortOrder]);

// ============================================================
// PAGINATION
// ============================================================
const totalPages = Math.max(
  1,
  Math.ceil(sortedHouseholds.length / pageSize)
);

const paginatedHouseholds = useMemo(() => {
  const startIndex = (currentPage - 1) * pageSize;

  return sortedHouseholds.slice(
    startIndex,
    startIndex + pageSize
  );
}, [sortedHouseholds, currentPage, pageSize]);

// Reset to first page when filters or sorting change
useEffect(() => {
  setCurrentPage(1);
}, [search, statusFilter, sortBy, sortOrder]);

// Keep the current page valid after refreshing or removing records
useEffect(() => {
  if (currentPage > totalPages) {
    setCurrentPage(totalPages);
  }
}, [currentPage, totalPages]);

const getDecisionMaker = (program) => {
  return (
    program.approved_by_name ||
    program.decided_by_name ||
    program.approver_name ||
    '—'
  );
};

  // ============================================================
  // COUNTS
  // ============================================================
  // ============================================================
// COUNTS
// ============================================================
const approvedCount = combinedHistory.filter(
  (item) =>
    String(item.validation_status || '').toLowerCase() === 'approved'
).length;

const rejectedCount = combinedHistory.filter(
  (item) =>
    String(item.validation_status || '').toLowerCase() === 'rejected'
).length;

  // ============================================================
  // RENDER
  // ============================================================
  return (
    <div className="min-h-screen p-6">

      {/* HEADER */}
      <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-4xl font-bold text-black pt-5">
            History
          </h1>

          <p className="mt-1 text-gray-600 text-xl">
            View approved and rejected beneficiary records,
            assistance programs, decision makers, dates, and remarks.
          </p>

        </div>

        {false && user?.roles?.toLowerCase() === 'staff' && (
  <button
    type="button"
    onClick={() => navigate('/distribution-program')}
    className="w-fit rounded-lg bg-[#6E2430] px-4 py-2 font-medium text-xl text-white transition hover:bg-[#581c26]"
  >
    + Manage Distribution
  </button>
)}

        <button
          type="button"
          onClick={loadHistory}
          disabled={loading}
          className="flex w-fit items-center text-xl gap-2 rounded-lg bg-[#6E2430] px-4 py-2 font-medium text-white transition hover:bg-[#581c26] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw
            size={20}
            className={loading ? 'animate-spin' : ''}
          />
          Refresh
        </button>
      </div>

      {/* ERROR */}
      {error && (
        <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* SUMMARY CARDS */}
      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">

        {/* TOTAL */}
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-2xl font-medium text-gray-500">
                Total Records
              </p>

              <p className="mt-1 text-4xl font-bold text-[#6E2430]">
                {combinedHistory.length}
              </p>
            </div>

            <div className="rounded-full bg-[#F4E3E5] p-3 text-[#6E2430]">
              <FileText size={30} />
            </div>
          </div>
        </div>

        {/* APPROVED */}
        <div className="rounded-xl border border-green-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-2xl font-medium text-gray-500">
                Approved
              </p>

              <p className="mt-1 text-4xl font-bold text-green-600">
                {approvedCount}
              </p>
            </div>

            <div className="rounded-full bg-green-100 p-3 text-green-600">
              <CheckCircle size={30} />
            </div>
          </div>
        </div>

        {/* REJECTED */}
        <div className="rounded-xl border border-red-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-2xl font-medium text-gray-500">
                Rejected
              </p>

              <p className="mt-1 text-4xl font-bold text-red-600">
                {rejectedCount}
              </p>
            </div>

            <div className="rounded-full bg-red-100 p-3 text-red-600">
              <XCircle size={30} />
            </div>
          </div>
        </div>

      </div>

      {/* FILTERS */}
      <div className="mb-5 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-center">

          {/* SEARCH */}
          <div className="relative flex-1">
            <Search
              size={20}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />

            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search household, Purok, address, or program..."
              className="w-full text-2xl rounded-lg border border-gray-300 py-3 pl-10 pr-4 outline-none focus:border-[#6E2430] focus:ring-1 focus:ring-[#6E2430]"
            />
          </div>

          {/* STATUS */}
          <div className="relative w-full md:w-56">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full text-2xl appearance-none rounded-lg border border-gray-300 bg-white px-4 py-3 pr-10 font-medium outline-none focus:border-[#6E2430] focus:ring-1 focus:ring-[#6E2430]"
            >
              <option value="All">All Status</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
            </select>

            <ChevronDown
              size={30}
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-500"
            />
          </div>

          {/* SORTING */}
<div className="mt-4 flex flex-col gap-3 border-t border-gray-100 pt-4 md:flex-row md:items-center">

  <label className="text-xl font-semibold text-gray-600">
    Sort by:
  </label>

  <select
    value={sortBy}
    onChange={(e) => setSortBy(e.target.value)}
    className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-xl outline-none focus:border-[#6E2430] md:w-64"
  >
    <option value="household_head_name">
      Household Head
    </option>

    <option value="purok">
      Purok
    </option>

    <option value="vulnerability">
      Vulnerability
    </option>

    <option value="programs">
      Number of Programs
    </option>

    <option value="latest_decision">
      Latest Decision Date
    </option>
  </select>

  <button
    type="button"
    onClick={() =>
      setSortOrder((previous) =>
        previous === 'asc' ? 'desc' : 'asc'
      )
    }
    className="flex w-fit items-center gap-2 rounded-lg border border-[#6E2430] px-4 py-3 text-xl font-medium text-[#6E2430] transition hover:bg-[#6E2430] hover:text-white"
  >
    {sortOrder === 'asc' ? (
      <>
        <ChevronUp size={22} />
        Ascending
      </>
    ) : (
      <>
        <ChevronDown size={22} />
        Descending
      </>
    )}
  </button>

</div>

        </div>
      </div>

      {/* CONTENT */}
      <div className="rounded-xl border border-gray-200 bg-white shadow-sm">

        {/* CONTENT HEADER */}
        <div className="border-b border-gray-200 bg-[#FFF7F7] px-5 py-4">
          <h2 className="text-3xl font-bold text-[#6E2430]">
            Beneficiary Records
          </h2>

          <p className="text-xl text-gray-500">
  {sortedHouseholds.length} household
  {sortedHouseholds.length !== 1 ? 's' : ''} found
</p>
        </div>

        {/* LOADING */}
        {loading ? (
          <div className="flex justify-center py-16">
            <div className="h-10 w-10 animate-spin rounded-full border-4 border-gray-200 border-t-[#6E2430]" />
          </div>

        ) : groupedHouseholds.length === 0 ? (

          /* EMPTY */
          <div className="py-16 text-center">
            <FileText
              size={55}
              className="mx-auto mb-3 text-gray-300"
            />

            <p className="font-semibold text-xl text-gray-500">
              No history records found.
            </p>

            <p className="mt-1 text-lg text-gray-400">
              Approved and rejected beneficiary records will appear here.
            </p>
          </div>

        ) : (

          /* HOUSEHOLDS */
          <div className="divide-y divide-gray-200">

            {paginatedHouseholds.map((household) => {
              const isExpanded =
                expandedHousehold === household.household_id;

          

              return (
                <div key={household.household_id}>

                  {/* HOUSEHOLD ROW */}
                  <div className="flex flex-col gap-4 p-3 lg:flex-row lg:items-center lg:justify-between">

                    <div className="flex items-start gap-4">

                      <div className="rounded-full bg-[#F4E3E5] p-3 text-[#6E2430]">
                        <Users size={30} />
                      </div>
                    

                      <div>
                        <h3 className="text-2xl font-bold text-gray-800">
                          {household.household_head_name ||
                            'Unnamed Household'}
                        </h3>

                        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xl text-gray-500">

                          <span>
                            Purok: {household.purok || '—'}
                          </span>

                          <span>
                            Vulnerability:{' '}
                            {household.vulnerability || '—'}
                          </span>

                          <span>
                            {household.programs.length} program
                            {household.programs.length !== 1
                              ? 's'
                              : ''}
                          </span>

                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">

                      {/* VIEW */}
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedHousehold(household)
                        }
                        className="flex items-center gap-2 text-xl rounded-lg border border-[#6E2430] px-4 py-2 font-medium text-[#6E2430] transition hover:bg-[#6E2430] hover:text-white"
                      >
                        <Eye size={25} />
                        View
                      </button>

                      {/* PROGRAMS */}
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedHousehold(
                            isExpanded
                              ? null
                              : household.household_id
                          )
                        }
                        className="flex text-xl items-center gap-2 rounded-lg bg-[#6E2430] px-4 py-2 font-medium text-white transition hover:bg-[#581c26]"
                      >
                        {isExpanded ? (
                          <>
                            <ChevronUp size={25} />
                            Hide
                          </>
                        ) : (
                          <>
                            <ChevronDown size={25} />
                            Programs
                          </>
                        )}
                      </button>

                    </div>
                  </div>

                  {/* PROGRAM DETAILS */}
                  {isExpanded && (
                    <div className="border-t border-gray-100 bg-gray-50 px-5 py-4">

                  

                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[950px] text-left">

                          <thead>
                            <tr className="border-b border-gray-200 text-xl text-gray-500">

                              <th className="px-4 py-3">
                                Assistance Program
                              </th>

                              <th className="px-4 py-3">
                                Status
                              </th>

                              <th className="px-4 py-3">
                                Decided By
                              </th>

                              <th className="px-4 py-3">
                                Decision Date
                              </th>

                              <th className="px-4 py-3">
                                Remarks
                              </th>

                              <th className="px-4 py-3">
                                Deactivated Date
                              </th>
                            </tr>
                          </thead>

                          <tbody>
                            {household.programs.map((program) => (
                              <tr
                                key={program.validation_id}
                                className="border-b border-gray-100 last:border-0"
                              >

                                {/* PROGRAM */}
                                <td className="px-4 py-4 text-xl font-semibold text-gray-800">
  <div className="flex flex-col items-start gap-2">
    <span>{program.program_name || '—'}</span>

    {program.record_type === 'Calamity' && (
      <span className="rounded-full border border-orange-200 bg-orange-100 px-3 py-1 text-sm font-semibold text-orange-700">
        Calamity Assistance
      </span>
    )}
  </div>
</td>

                                {/* STATUS */}
                                <td className="px-4 py-4">
                                  <span
                                    className={`inline-flex text-xl items-center gap-2 rounded-full border px-3 py-1 text-sm font-semibold ${getStatusStyle(
                                      program.validation_status
                                    )}`}
                                  >
                                    {getStatusIcon(
                                      program.validation_status
                                    )}

                                    {program.validation_status || '—'}
                                  </span>
                                </td>

                                {/* DECISION MAKER */}
                                <td className="px-4 py-4 text-gray-700 text-xl">
                                  {getDecisionMaker(program)}
                                </td>

                                {/* DATE */}
                                <td className="px-4 py-4 text-gray-600 text-xl">
                                  {formatDate(
                                    getDecisionDate(program)
                                  )}
                                </td>

                                {/* REMARKS */}
                                <td className="max-w-xs text-xl px-4 py-4 text-gray-600">
                                  {program.remarks || 'No remarks'}
                                </td>

                                {/* DEACTIVATED DATE */}
                                <td className="max-w-xs px-4 py-4 text-xl">
  {program.deactivated_at ? (
    <span className="font-semibold text-red-600">
      {formatDate(program.deactivated_at)}
    </span>
  ) : (
    <span className="inline-flex rounded-full border border-green-200 bg-green-100 px-3 py-1 font-semibold text-green-700">
      Active
    </span>
  )}
</td>

                              </tr>
                            ))}
                          </tbody>

                        </table>
                      </div>
                    </div>
                  )}

                </div>
              );
            })}

          </div>

          
        )}
      </div>

      {/* PAGINATION */}
{!loading && sortedHouseholds.length > 0 && (
  <div className="flex flex-col gap-4 border-t border-gray-200 bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between">

    {/* RESULTS RANGE */}
    <p className="text-lg text-gray-600">
      Showing{' '}
      <span className="font-semibold text-[#6E2430]">
        {(currentPage - 1) * pageSize + 1}
      </span>
      {' '}to{' '}
      <span className="font-semibold text-[#6E2430]">
        {Math.min(
          currentPage * pageSize,
          sortedHouseholds.length
        )}
      </span>
      {' '}of{' '}
      <span className="font-semibold text-[#6E2430]">
        {sortedHouseholds.length}
      </span>
      {' '}households
    </p>

    {/* PAGE CONTROLS */}
    <div className="flex flex-wrap items-center gap-2">

      <button
        type="button"
        onClick={() =>
          setCurrentPage((page) => Math.max(1, page - 1))
        }
        disabled={currentPage === 1}
        className="rounded-lg border border-gray-300 px-4 py-2 text-lg font-medium text-gray-700 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
      >
        Previous
      </button>

      {Array.from(
        { length: totalPages },
        (_, index) => index + 1
      ).map((page) => (
        <button
          key={page}
          type="button"
          onClick={() => setCurrentPage(page)}
          className={`min-w-10 rounded-lg border px-3 py-2 text-lg font-semibold transition ${
            currentPage === page
              ? 'border-[#6E2430] bg-[#6E2430] text-white'
              : 'border-gray-300 text-gray-700 hover:bg-gray-100'
          }`}
        >
          {page}
        </button>
      ))}

      <button
        type="button"
        onClick={() =>
          setCurrentPage((page) =>
            Math.min(totalPages, page + 1)
          )
        }
        disabled={currentPage === totalPages}
        className="rounded-lg border border-gray-300 px-4 py-2 text-lg font-medium text-gray-700 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
      >
        Next
      </button>

    </div>
  </div>
)}


      {/* ========================================================
          HOUSEHOLD DETAILS MODAL
      ======================================================== */}
      {selectedHousehold && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setSelectedHousehold(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white shadow-2xl scrollbar-hide"
            onClick={(e) => e.stopPropagation()}
          >

            {/* MODAL HEADER */}
            <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-6 py-5">

              <div>
                <h2 className="text-3xl font-bold text-[#6E2430]">
                  Household Details
                </h2>

                <p className="text-xl text-gray-500">
                  Assistance program history
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedHousehold(null)}
                className="rounded-full p-2 text-gray-500 hover:bg-gray-100"
              >
                <X size={30} />
              </button>

            </div>

            {/* HOUSEHOLD INFORMATION */}
            <div className="grid grid-cols-1 gap-4 p-6 md:grid-cols-2">

              <div className="rounded-lg bg-gray-50 p-4">
                <p className="text-xl text-gray-500">
                  Household Head
                </p>

                <p className="mt-1 text-xl font-bold text-gray-800">
                  {selectedHousehold.household_head_name || '—'}
                </p>
              </div>

              <div className="rounded-lg bg-gray-50 p-4">
                <p className="text-xl text-gray-500">
                  Purok
                </p>

                <p className="mt-1 text-xl font-bold text-gray-800">
                  {selectedHousehold.purok || '—'}
                </p>
              </div>

              <div className="rounded-lg bg-gray-50 p-4">
                <p className="text-xl text-gray-500">
                  Vulnerability
                </p>

                <p className="mt-1 text-xl font-bold text-gray-800">
                  {selectedHousehold.vulnerability || '—'}
                </p>
              </div>

              <div className="rounded-lg bg-gray-50 p-4">
                <p className="text-xl text-gray-500">
                  Address
                </p>

                <p className="mt-1 text-xl font-bold text-gray-800">
                  {selectedHousehold.address || '—'}
                </p>
              </div>

            </div>

            
{/* PROGRAM HISTORY */}
<div className="px-6 pb-6">
  <h3 className="mb-3 text-2xl font-bold text-[#6E2430]">
    Assistance Program History
  </h3>

  <div className="space-y-3">
    {selectedHousehold.programs.map((program) => (
      <div
        key={program.validation_id}
        className="rounded-xl border border-gray-200 p-4"
      >
        <div className="flex flex-col text-xl gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            <p className="font-bold text-gray-800">
              {program.program_name || '—'}
            </p>

            <p className="mt-1 text-xl text-gray-500">
              Decision by:{' '}
              <span className="font-medium text-gray-700">
                {getDecisionMaker(program)}
              </span>
            </p>

            <p className="text-xl text-gray-500">
              Date:{' '}
              {formatDate(getDecisionDate(program))}
            </p>
          </div>

          <span
            className={`inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1 text-xl font-semibold ${getStatusStyle(
              program.validation_status
            )}`}
          >
            {getStatusIcon(program.validation_status)}
            {program.validation_status || '—'}
          </span>
        </div>

        {/* PROGRAM DESCRIPTION */}
        {program.description && (
          <div className="mt-3 rounded-lg bg-gray-50 p-3">
            <p className="text-xl font-semibold uppercase text-gray-500">
              Program Description
            </p>

            <p className="mt-1 text-xl text-gray-700">
              {program.description}
            </p>
          </div>
        )}

        {/* REMARKS */}
        <div className="mt-3 rounded-lg bg-gray-50 p-3">
          <p className="text-xl font-semibold uppercase text-gray-500">
            Remarks
          </p>

          <p className="mt-1 text-xl text-gray-700">
            {program.remarks || 'No remarks'}
          </p>
        </div>

        {/* DEACTIVATED DATE - VISIBLE ONLY WHEN DEACTIVATED */}
{/* DEACTIVATED DATE - ONLY SHOW WHEN PROGRAM IS INACTIVE */}
{program.record_type !== 'Calamity' &&
  program.is_active === false && (
    <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3">
      <p className="text-xl font-semibold uppercase text-red-700">
        Deactivated Date
      </p>

      <p className="mt-1 text-xl text-gray-700">
        {program.deactivated_at
          ? formatDate(program.deactivated_at)
          : 'Date not available'}
      </p>
    </div>
  )}

        {/* CALAMITY DAMAGE DETAILS */}
        {program.record_type === 'Calamity' && (
          <div className="mt-3 rounded-lg border border-orange-200 bg-orange-50 p-4">
            <p className="mb-3 text-xl font-bold text-orange-800">
              Calamity Damage Information
            </p>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <p className="text-lg font-semibold text-gray-500">
                  Risk Level
                </p>
                <p className="text-xl text-gray-800">
                  {program.risk_level || '—'}
                </p>
              </div>

              <div>
                <p className="text-lg font-semibold text-gray-500">
                  House Type
                </p>
                <p className="text-xl text-gray-800">
                  {program.house_type || '—'}
                </p>
              </div>

              <div>
                <p className="text-lg font-semibold text-gray-500">
                  Roof Damage
                </p>
                <p className="text-xl text-gray-800">
                  {program.roof_damage || '—'}
                </p>
              </div>

              <div>
                <p className="text-lg font-semibold text-gray-500">
                  Wall Damage
                </p>
                <p className="text-xl text-gray-800">
                  {program.wall_damage || '—'}
                </p>
              </div>

              <div>
                <p className="text-lg font-semibold text-gray-500">
                  Flooding Level
                </p>
                <p className="text-xl text-gray-800">
                  {program.flooding_level || '—'}
                </p>
              </div>

              <div>
                <p className="text-lg font-semibold text-gray-500">
                  Damage Risk Score
                </p>
                <p className="text-xl text-gray-800">
                  {program.damage_risk ?? '—'}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    ))}
  </div>
</div>


          </div>
        </div>
      )}




    </div>
  );
}

export default History;