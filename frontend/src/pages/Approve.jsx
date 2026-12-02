import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import toast from 'react-hot-toast';
import {
  PageHeader,
  Band,
  Status,
  Spinner,
  Button,
} from '../components/ui';

const errorMessage = (e, fallback) =>
  e?.response?.data?.error ||
  e?.response?.data?.message ||
  e?.message ||
  fallback;

export default function Approve() {
  const [households, setHouseholds] = useState([]);
  const [loadingHouseholds, setLoadingHouseholds] = useState(true);
  const [saving, setSaving] = useState(false);

  // { household, decision, remarks }
  const [selectedHousehold, setSelectedHousehold] = useState(null);

  const [incomeProofImages, setIncomeProofImages] = useState([]);
  const [loadingIncomeProof, setLoadingIncomeProof] = useState(false);

  /* =========================================================
     LOAD HOUSEHOLDS AWAITING APPROVAL
  ========================================================= */

  const loadHouseholds = useCallback(async () => {
    try {
      setLoadingHouseholds(true);

      const data = await api.get('/validation/beneficiary-validation');

      setHouseholds(
        Array.isArray(data?.households) ? data.households : []
      );
    } catch (e) {
      console.error('Failed to load ML-validated households:', e);

      setHouseholds([]);

      toast.error(
        errorMessage(
          e,
          'Failed to load households awaiting Captain approval.'
        )
      );
    } finally {
      setLoadingHouseholds(false);
    }
  }, []);

  useEffect(() => {
    loadHouseholds();
  }, [loadHouseholds]);

  /* =========================================================
     LOAD INCOME-PROOF IMAGES FOR THE OPEN MODAL
     A cancelled flag stops a slow response for a previous
     household from overwriting the current one.
  ========================================================= */

  const householdId = selectedHousehold?.household?.household_id;

  useEffect(() => {
    if (!householdId) {
      setIncomeProofImages([]);
      setLoadingIncomeProof(false);
      return undefined;
    }

    let cancelled = false;

    const load = async () => {
      setLoadingIncomeProof(true);
      setIncomeProofImages([]);

      try {
        const data = await api.get(
          `/households/${encodeURIComponent(householdId)}/income-proofs`
        );

        if (!cancelled) {
          setIncomeProofImages(
            Array.isArray(data?.images) ? data.images : []
          );
        }
      } catch (e) {
        console.error('Failed to load income-proof images:', e);

        if (!cancelled) {
          setIncomeProofImages([]);
          toast.error(
            errorMessage(e, 'Failed to load income-proof images.')
          );
        }
      } finally {
        if (!cancelled) setLoadingIncomeProof(false);
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [householdId]);

  /* =========================================================
     MODAL
  ========================================================= */

  const openHouseholdDecision = (household, decision) => {
    // Start in the loading state so "No image" never flashes
    // before the images arrive.
    setIncomeProofImages([]);
    setLoadingIncomeProof(true);

    setSelectedHousehold({ household, decision, remarks: '' });
  };

  const closeHouseholdDecision = useCallback(() => {
    if (!saving) setSelectedHousehold(null);
  }, [saving]);

  // Escape closes the modal.
  useEffect(() => {
    if (!selectedHousehold) return undefined;

    const onKeyDown = (event) => {
      if (event.key === 'Escape') closeHouseholdDecision();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedHousehold, closeHouseholdDecision]);

  /* =========================================================
     DECISION
  ========================================================= */

  const decideHousehold = async () => {
    if (saving) return;

    const validation = selectedHousehold?.household;

    if (!validation?.validation_id) {
      toast.error('Invalid beneficiary validation ID.');
      return;
    }

    const decision = selectedHousehold.decision;
    const remarks = selectedHousehold.remarks?.trim() || '';

    if (!['Approved', 'Rejected'].includes(decision)) {
      toast.error('Invalid Captain decision.');
      return;
    }

    if (decision === 'Rejected' && !remarks) {
      toast.error('Please provide a reason for returning this beneficiary.');
      return;
    }

    // Approval requires income proof (the button is also disabled).
    if (
      decision === 'Approved' &&
      (loadingIncomeProof || incomeProofImages.length === 0)
    ) {
      toast.error(
        'An income-proof image is required before approving this household.'
      );
      return;
    }

    try {
      setSaving(true);

      await api.patch(
        `/validation/beneficiary-validation/${encodeURIComponent(
          validation.validation_id
        )}/decision`,
        {
          decision,
          remarks: remarks || 'Captain approved the beneficiary.',
        }
      );

      setSelectedHousehold(null);

      toast.success(
        decision === 'Approved'
          ? 'Household beneficiary approved successfully.'
          : 'Household beneficiary returned successfully.'
      );

      await loadHouseholds();
    } catch (e) {
      console.error('Failed to save beneficiary decision:', e);

      toast.error(errorMessage(e, 'Failed to save the Captain decision.'));
    } finally {
      setSaving(false);
    }
  };

  /* =========================================================
     RENDER
  ========================================================= */

  const modalHousehold = selectedHousehold?.household;
  const isApproving = selectedHousehold?.decision === 'Approved';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Approve Household Data"
        subtitle="Review validated households and assistance requests."
      />

      {/* SUMMARY */}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <div className="text-xl font-bold tracking-wide text-head">
            AWAITING APPROVAL
          </div>

          <div className="text-[36px] font-extrabold leading-tight text-ink">
            {households.length}
          </div>

          <div className="text-xl font-semibold text-amber-soft">
            Requires Captain review
          </div>
        </div>
      </div>

      {/* LIST */}

      <Band title="Assistance Program Waiting For Approval">
        {loadingHouseholds ? (
          <div className="flex justify-center py-10">
            <Spinner />
          </div>
        ) : (
          <div className="max-h-[600px] overflow-y-auto overflow-x-hidden pr-2">
            <div className="space-y-4">
              {households.map((h) => (
                <div
                  key={h.validation_id}
                  className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                    <div>
                      <div className="text-lg font-bold text-ink">
                        Household Name:{' '}
                        {h.household_head_name || 'Unnamed Household'}
                      </div>

                      <div className="mt-1 text-lg text-ink">
                        Purok {h.purok || '—'}
                      </div>

                      <div className="mt-1">
                        <Status status={h.validation_status || 'Pending'} />
                      </div>
                    </div>

                    <div className="flex shrink-0 gap-2">
                      <Button
                        variant="success"
                        onClick={() => openHouseholdDecision(h, 'Approved')}
                        disabled={saving}
                      >
                        Approve
                      </Button>

                      <Button
                        variant="outline"
                        onClick={() => openHouseholdDecision(h, 'Rejected')}
                        disabled={saving}
                      >
                        Return
                      </Button>
                    </div>
                  </div>

                  <div className="mt-5 grid grid-cols-1 gap-x-8 gap-y-3 text-lg md:grid-cols-2">
                    <div>
                      <span className="font-bold text-ink">
                        Household ID:{' '}
                      </span>
                      <span className="text-muted">
                        {h.household_id || '—'}
                      </span>
                    </div>

                    <div>
                      <span className="font-bold text-ink">
                        Classification:{' '}
                      </span>
                      <span className="text-muted">
                        {h.vulnerability || '—'}
                      </span>
                    </div>

                    <div>
                      <span className="font-bold text-ink">
                        Encoded By:{' '}
                      </span>
                      <span className="text-muted">
                        {h.encoded_by || '—'}
                      </span>
                    </div>

                    <div>
                      <span className="font-bold text-ink">
                        Monthly Income:{' '}
                      </span>
                      <span className="text-muted">
                        ₱{Number(h.monthly_income || 0).toLocaleString()}
                      </span>
                    </div>

                    <div>
                      <span className="font-bold text-ink">
                        Family Number:{' '}
                      </span>
                      <span className="text-muted">
                        {h.family_number ?? '—'}
                      </span>
                    </div>

                    <div>
                      <span className="font-bold text-ink">
                        Assistance Program:{' '}
                      </span>
                      <span className="text-muted">
                        {h.program_name ||
                          (Array.isArray(h.suggested_programs)
                            ? h.suggested_programs.join(', ')
                            : h.suggested_programs) ||
                          '—'}
                      </span>
                    </div>
                  </div>
                </div>
              ))}

              {households.length === 0 && (
                <div className="rounded-lg border border-dashed border-gray-300 py-12 text-center">
                  <div className="text-lg font-semibold text-ink">
                    No households awaiting approval
                  </div>

                  <p className="mt-1 text-sm text-muted">
                    ML-validated households will appear here.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </Band>

      {/* MODAL */}

      {selectedHousehold && modalHousehold && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          onClick={closeHouseholdDecision}
        >
          {/* max-h + overflow keep the buttons reachable on small screens */}
          <div
            className="max-h-7xl w-full max-w-7xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-ink">
              {isApproving ? 'Confirm Household Approval' : 'Return Household'}
            </h3>

            <p className="mt-2 text-xl leading-6 text-muted">
              {isApproving
                ? `Approve "${
                    modalHousehold.household_head_name || 'this household'
                  }" for ${
                    modalHousehold.program_name ||
                    'the selected assistance program'
                  }?`
                : `Return "${
                    modalHousehold.household_head_name || 'this household'
                  }" for further review?`}
            </p>

            <div className="mt-4 rounded-lg bg-gray-50 p-4 text-xl">
              <div>
                <span className="font-bold text-ink">Household ID: </span>
                <span className="text-muted">
                  {modalHousehold.household_id}
                </span>
              </div>

              <div className="mt-1">
                <span className="font-bold text-ink">
                  ML Classification:{' '}
                </span>
                <span className="text-muted">
                  {modalHousehold.vulnerability || '—'}
                </span>
              </div>

              <div className="mt-1">
                <span className="font-bold text-ink">
                  Assistance Program:{' '}
                </span>
                <span className="text-muted">
                  {modalHousehold.program_name || '—'}
                </span>
              </div>
            </div>

            {/* INCOME PROOF */}

            <div className="mt-5 rounded-lg border border-gray-200 bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <h4 className="text-lg font-bold text-ink">
                  Household Income Proof
                </h4>

                {!loadingIncomeProof && (
                  <span
                    className={
                      incomeProofImages.length > 0
                        ? 'rounded-full bg-green-100 px-3 py-1 text-sm font-semibold text-green-700'
                        : 'rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-700'
                    }
                  >
                    {incomeProofImages.length > 0
                      ? `${incomeProofImages.length} Image(s) Uploaded`
                      : 'No Image Uploaded'}
                  </span>
                )}
              </div>

              {loadingIncomeProof ? (
                <div className="flex justify-center py-8">
                  <Spinner />
                </div>
              ) : incomeProofImages.length > 0 ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {incomeProofImages.map((image, index) => (
                    <div
                      key={image.path || index}
                      className="overflow-hidden rounded-lg border border-gray-200 bg-gray-50"
                    >
                      <a
                        href={image.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="View full-size income-proof image"
                      >
                        <img
                          src={image.url}
                          alt={`Household income proof ${index + 1}`}
                          className="h-56 w-full cursor-zoom-in object-contain bg-gray-100"
                        />
                      </a>

                      <div className="flex items-center justify-between gap-2 p-3">
                        <span className="truncate text-sm font-medium text-ink">
                          Income Proof {index + 1}
                        </span>

                        <a
                          href={image.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 text-sm font-semibold text-[#6E2430] hover:underline"
                        >
                          View Full Image
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50 px-4 py-6 text-center">
                  <p className="font-semibold text-amber-800">
                    No income-proof image is available.
                  </p>

                  <p className="mt-1 text-sm text-amber-700">
                    An income-proof image is required before this household
                    can be approved for assistance.
                  </p>
                </div>
              )}
            </div>

            {/* REMARKS */}

            <div className="mt-4">
              <label
                htmlFor="household-remarks"
                className="mb-1 block text-xl font-bold text-ink"
              >
                Captain Remarks
                {!isApproving && (
                  <span className="ml-1 text-red-600">*</span>
                )}
              </label>

              <textarea
                id="household-remarks"
                value={selectedHousehold.remarks}
                onChange={(e) => {
                  const remarks = e.target.value;

                  setSelectedHousehold((current) =>
                    current ? { ...current, remarks } : current
                  );
                }}
                placeholder={
                  isApproving
                    ? 'Optional approval remarks...'
                    : 'Enter the reason for returning this household...'
                }
                rows={4}
                disabled={saving}
                className="w-full resize-none rounded-lg border border-gray-300 px-3 py-2 text-xl text-ink outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:bg-gray-100"
              />
            </div>

            {/* BUTTONS */}

            <div className="mt-5 flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={closeHouseholdDecision}
                disabled={saving}
              >
                Cancel
              </Button>

              <Button
                variant={isApproving ? 'success' : 'danger'}
                onClick={decideHousehold}
                disabled={
                  saving ||
                  (isApproving &&
                    (loadingIncomeProof || incomeProofImages.length === 0))
                }
              >
                {saving
                  ? 'Saving...'
                  : isApproving
                    ? 'Confirm Approval'
                    : 'Confirm Return'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}