import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { api } from '../lib/api';

import {
  PageHeader,
  Input,
  Select,
  Button
} from '../components/ui';

// ============================================================
// HELPERS
// ============================================================

const calculateAge = (birthday) => {
  if (!birthday) return '';

  const parts = String(birthday).slice(0, 10).split('-');
  if (parts.length !== 3) return '';

  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!year || !month || !day) return '';

  const today = new Date();
  let age = today.getFullYear() - year;

  const birthdayHasNotOccurred =
    today.getMonth() + 1 < month ||
    (today.getMonth() + 1 === month && today.getDate() < day);

  if (birthdayHasNotOccurred) age -= 1;
  if (age < 0 || age > 120) return '';

  return age;
};

// Age as a payload value: a number (including 0) or null.
const ageOrNull = (birthday) => {
  const age = calculateAge(birthday);
  return age === '' ? null : age;
};

// Accepts true/false, 'Yes'/'No', 'true'/'false', '1'/'0'.
// Returns 'Yes', 'No' or '' (not specified / unrecognized).
const normalizeYesNo = (value) => {
  if (value === true) return 'Yes';
  if (value === false) return 'No';

  const text = String(value ?? '').trim().toLowerCase();

  if (['yes', 'y', 'true', '1'].includes(text)) return 'Yes';
  if (['no', 'n', 'false', '0'].includes(text)) return 'No';

  return '';
};

// ============================================================
// OPTION LISTS (shared by the household form, member form, CSV)
// ============================================================

const OCCUPATIONS_WITH_DETAILS = ['Self-employed', 'Government', 'Private'];

const OCCUPATION_OPTIONS = [
  ['Unemployed', 'Unemployed'],
  ['Self-employed', 'Self-employed'],
  ['Government', 'Government Employee'],
  ['Private', 'Private Employee'],
];

const EDUCATION_OPTIONS = [
  ['None', 'None'],
  ['Elementary Level', 'Elementary Level'],
  ['Elementary Graduate', 'Elementary Graduate'],
  ['Junior High Level', 'Junior High Level'],
  ['Junior High Graduate', 'Junior High Graduate'],
  ['Senior High School Level', 'Senior High School Level'],
  ['Senior High School Graduate', 'Senior High School Graduate'],
  ['ALS', 'Alternative Learning System'],
  ['Vocational', 'Vocational'],
  ['College Level', 'College Level'],
  ['College Graduate', 'College Graduate'],
  ["Master's Degree", "Master's Degree"],
  ['Doctoral Degree', 'Doctoral Degree'],
];

// Older saved records used a different spelling.
const LEGACY_EDUCATION = {
  'Senior High Graduate': 'Senior High School Graduate',
};

const normalizeEducation = (value) =>
  LEGACY_EDUCATION[value] || value || '';

const MEMBER_CIVIL_STATUS_OPTIONS = [
  'Single',
  'Married',
  'Widowed',
  'Separated',
  'Divorced',
  'Live-in',
];

const HOUSEHOLD_CIVIL_STATUS_OPTIONS = [
  'Single',
  'Married',
  'Widowed',
  'Separated',
  'Live-in',
];

const BLOOD_TYPES = [
  'A', 'A+', 'A-', 'B', 'B+', 'B-',
  'AB+', 'AB-', 'O+', 'O-', 'O', 'Unknown',
];

const MAX_INCOME_PROOF_SIZE = 5 * 1024 * 1024;
const MAX_INCOME_PROOF_FILES = 5;

const ALLOWED_INCOME_PROOF_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
];

const PUROKS = [
  ['1', 'Purok 1'],
  ['1-A', 'Purok 1-A'],
  ['2', 'Purok 2'],
  ['2-A', 'Purok 2-A'],
  ['3', 'Purok 3'],
  ['3-A', 'Purok 3-A'],
  ['4', 'Purok 4'],
  ['5', 'Purok 5'],
  ['5-A', 'Purok 5-A'],
  ['5-B', 'Purok 5-B'],
  ['5-C', 'Purok 5-C'],
  ['6', 'Purok 6'],
  ['6-A', 'Purok 6-A'],
  ['7', 'Purok 7'],
  ['7-A', 'Purok 7-A'],
  ['8', 'Purok 8'],
  ['8-A', 'Purok 8-A'],
  ['9', 'Purok 9'],
  ['9-A', 'Purok 9-A'],
];

// ============================================================
// DEFAULT FORMS
// ============================================================

const EMPTY = {
  surname: '',
  given_name: '',
  middle_name: '',

  household_status: 'Active',

  family_position: '',
  family_number: '',
  address: '',
  purok: '',
  residence: '',
  length_residency: '',

  sex: '',
  birthday: '',
  birth_place: '',
  blood_type: '',
  civil_status: '',
  disability_present: null,
  disability_details: '',
  leading_illnesses: '',
  highest_education: '',
  occupation: '',
  occupation_details: '',
  business: '',
  contact_number: '',
  religion: '',
  ethnicity: '',
  monthly_income: '',

  with_electricity: '',
  sanitary_toilet: '',
  potable_water_supply: '',
  four_ps_member: '',
  consent: '',
  created_at: '',
};

const EMPTY_MEMBER = {
  full_name: '',
  relationship_hh: '',
  birthday: '',
  sex: '',
  civil_status: '',
  education_attainment: '',
  occupation: '',
  occupation_details: '',
  disability_present: '',
  monthly_income: '',
};

const EMPTY_OCCUPATION_DETAILS = {
  'Self-employed': '',
  Government: '',
  Private: '',
};

// The server stores 'None' when an occupation has no details.
const cleanDetails = (value) =>
  !value || value === 'None' ? '' : value;

// ============================================================
// MEMBER PAYLOAD (single source of truth: add, save, bulk import)
// ============================================================

const buildMemberPayload = (m) => {
  const occupation = (m.occupation || '').trim();

  const income =
    m.monthly_income === '' || m.monthly_income == null
      ? null
      : Number(m.monthly_income);

  return {
    full_name: (m.full_name || '').trim(),
    relationship_hh: (m.relationship_hh || '').trim() || null,
    birthday: m.birthday ? String(m.birthday).slice(0, 10) : null,
    age: m.birthday ? ageOrNull(m.birthday) : null,
    sex: m.sex || null,
    civil_status: m.civil_status || null,
    education_attainment:
      normalizeEducation((m.education_attainment || '').trim()) || null,
    occupation,
    occupation_details: OCCUPATIONS_WITH_DETAILS.includes(occupation)
      ? (m.occupation_details || '').trim()
      : '',
    disability_present: normalizeYesNo(m.disability_present) || null,
    monthly_income: Number.isFinite(income) ? income : null,
  };
};

// Returns an error message, or '' when the member is valid.
const validateMemberPayload = (payload) => {
  if (!payload.full_name) return 'Please enter the member full name.';

  if (
    OCCUPATIONS_WITH_DETAILS.includes(payload.occupation) &&
    !payload.occupation_details
  ) {
    return `Please enter the occupation details for ${payload.occupation}.`;
  }

  return '';
};

// ============================================================
// SMALL UI PIECES
// ============================================================

const Row = ({ label, children }) => (
  <div className="flex flex-col gap-1">
    <span className="text-[18px] font-semibold text-gray-700">
      {label}
    </span>

    {children}
  </div>
);

const YesNoUnknown = ({ label, value, onChange }) => (
  <Row label={label}>
    <Select value={value} onChange={onChange}>
      <option value="">Not specified</option>
      <option value="Yes">Yes</option>
      <option value="No">No</option>
    </Select>
  </Row>
);

const RadioGroup = ({ label, name, options, value, onChange }) => (
  <Row label={label}>
    <div className="flex flex-col gap-2 text-xl text-gray-800">
      {options.map((option) => (
        <label
          key={option.value}
          className="flex items-center gap-4 cursor-pointer"
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            className="accent-brand"
            required
          />

          <span>{option.label}</span>
        </label>
      ))}
    </div>
  </Row>
);

const MemberSelect = ({ label, value, onChange, children }) => (
  <div>
    <label className="block text-xl text-gray-700 font-bold mb-1">
      {label}
    </label>
    <select
      className="w-full border border-gray-300 rounded-md px-3 py-2 text-xl"
      value={value}
      onChange={onChange}
    >
      {children}
    </select>
  </div>
);

// ============================================================
// CSV HELPERS
// ============================================================

const normalizeCSVDate = (value) => {
  if (!value) return '';

  const text = String(value).trim();

  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;

  const match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);

  if (match) {
    const [, day, month, year] = match;
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }

  return '';
};

const normalizeCSVGender = (value) => {
  const gender = String(value || '').trim().toLowerCase();

  if (gender === 'male') return 'male';
  if (gender === 'female') return 'female';

  return '';
};

// Case-insensitive match against [value, label] pairs or plain strings.
// Returns the canonical value, or '' when there is no match.
const matchOption = (input, options) => {
  const text = String(input || '').trim().toLowerCase();
  if (!text) return '';

  for (const option of options) {
    const [value, label] = Array.isArray(option)
      ? option
      : [option, option];

    if (
      value.toLowerCase() === text ||
      label.toLowerCase() === text
    ) {
      return value;
    }
  }

  return '';
};

const parseCSV = (text) => {
  const rows = [];
  let row = [];
  let value = '';
  let insideQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];

    if (char === '"' && insideQuotes && next === '"') {
      value += '"';
      i++;
    } else if (char === '"') {
      insideQuotes = !insideQuotes;
    } else if (char === ',' && !insideQuotes) {
      row.push(value.trim());
      value = '';
    } else if ((char === '\n' || char === '\r') && !insideQuotes) {
      if (char === '\r' && next === '\n') i++;

      row.push(value.trim());

      if (row.some((cell) => cell !== '')) rows.push(row);

      row = [];
      value = '';
    } else {
      value += char;
    }
  }

  row.push(value.trim());
  if (row.some((cell) => cell !== '')) rows.push(row);

  if (rows.length < 2) {
    throw new Error('The CSV file has no member records.');
  }

  const headers = rows[0].map((header) =>
    header.replace(/^\uFEFF/, '').trim().toLowerCase()
  );

  if (!headers.includes('full_name')) {
    throw new Error('The CSV file must contain a full_name column.');
  }

  return rows.slice(1).map((values) => {
    const record = {};

    headers.forEach((header, index) => {
      record[header] = values[index] || '';
    });

    return record;
  });
};

// ============================================================
// MAIN COMPONENT
// ============================================================

export default function HouseholdForm() {
  const [params] = useSearchParams();
  const editId = params.get('id');
  const navigate = useNavigate();

  const [form, setForm] = useState({ ...EMPTY });
  const [members, setMembers] = useState([]);
  const [member, setMember] = useState({ ...EMPTY_MEMBER });

  // Household-level income evidence (not per member).
  const [incomeProofs, setIncomeProofs] = useState([]);
  const [incomeProofFiles, setIncomeProofFiles] = useState([]);
  const [incomeProofLoading, setIncomeProofLoading] = useState(false);
  const [incomeProofUploading, setIncomeProofUploading] = useState(false);
  const [previewImage, setPreviewImage] = useState(null);
  const [newImagePreviewUrls, setNewImagePreviewUrls] = useState([]);

  // Keeps the new household ID if a later step fails, so a retry
  // updates the same household instead of creating a duplicate.
  const [savedHouseholdId, setSavedHouseholdId] = useState(null);

  const [busy, setBusy] = useState(false);
  const [memberBusy, setMemberBusy] = useState(false);

  const [editingMemberId, setEditingMemberId] = useState(null);
  const [editingTemporaryMemberId, setEditingTemporaryMemberId] =
    useState(null);

  const [bulkPreview, setBulkPreview] = useState([]);
  const [bulkImportBusy, setBulkImportBusy] = useState(false);

  // Each occupation keeps its own details while the user switches.
  const [occupationDetails, setOccupationDetails] = useState({
    ...EMPTY_OCCUPATION_DETAILS,
  });

  const textCls =
    'w-full rounded-md border border-gray-300 px-3 py-2 text-lg text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-brand';

  // ============================================================
  // PREVIEW URLS FOR NEWLY SELECTED IMAGES
  // ============================================================

  useEffect(() => {
    const urls = incomeProofFiles.map((file) =>
      URL.createObjectURL(file)
    );

    setNewImagePreviewUrls(urls);

    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [incomeProofFiles]);

  // ============================================================
  // INCOME-PROOF SELECTION
  // ============================================================

  const handleIncomeProofSelection = (event) => {
    const selectedFiles = Array.from(event.target.files || []);

    if (!selectedFiles.length) return;

    const currentCount = incomeProofs.length + incomeProofFiles.length;
    const remainingSlots = Math.max(
      0,
      MAX_INCOME_PROOF_FILES - currentCount
    );

    if (remainingSlots === 0) {
      toast.error('Maximum of 5 income-proof images allowed.');
      event.target.value = '';
      return;
    }

    const validFiles = [];

    for (const file of selectedFiles) {
      if (validFiles.length >= remainingSlots) {
        toast.error('You can upload a maximum of 5 images.');
        break;
      }

      if (!ALLOWED_INCOME_PROOF_TYPES.includes(file.type)) {
        toast.error(
          `${file.name}: Only JPG, PNG, and WEBP images are allowed.`
        );
        continue;
      }

      if (file.size === 0) {
        toast.error(`${file.name}: The image file is empty.`);
        continue;
      }

      if (file.size > MAX_INCOME_PROOF_SIZE) {
        toast.error(`${file.name}: Image must not exceed 5 MB.`);
        continue;
      }

      validFiles.push(file);
    }

    setIncomeProofFiles((previous) => [...previous, ...validFiles]);

    // Allow selecting the same file again.
    event.target.value = '';
  };

  const removeIncomeProofFile = (index) => {
    setIncomeProofFiles((previous) =>
      previous.filter((_, fileIndex) => fileIndex !== index)
    );
  };

  // ============================================================
  // LOAD HOUSEHOLD FOR EDITING
  // ============================================================

  useEffect(() => {
    if (!editId) {
      setForm({ ...EMPTY });
      setMembers([]);
      setIncomeProofs([]);
      setIncomeProofFiles([]);
      setPreviewImage(null);
      setSavedHouseholdId(null);
      setOccupationDetails({ ...EMPTY_OCCUPATION_DETAILS });
      return;
    }

    const loadHousehold = async () => {
      try {
        const data = await api.get(`/households/${editId}`);

        const household = data?.household || {};

        const loadedMembers = Array.isArray(data?.members)
          ? data.members
          : [];

        const loadedOccupation = household.occupation ?? '';
        const loadedOccupationDetails = cleanDetails(
          household.occupation_details
        );

        setForm({
          surname: household.surname ?? '',
          given_name: household.given_name ?? '',
          middle_name: household.middle_name ?? '',
          birth_place: household.birth_place ?? '',
          blood_type: household.blood_type ?? '',
          disability_details: household.disability_details ?? '',
          leading_illnesses: household.leading_illnesses ?? '',
          ethnicity: household.ethnicity ?? '',
          business: household.business ?? '',

          with_electricity: household.with_electricity ?? '',
          sanitary_toilet: household.sanitary_toilet ?? '',
          potable_water_supply: household.potable_water_supply ?? '',
          four_ps_member: household.four_ps_member ?? '',
          consent: household.consent ?? '',
          household_status: household.household_status ?? 'Active',
          family_position: household.family_position ?? '',
          family_number: household.family_number ?? '',
          address: household.address ?? '',
          purok: household.purok ?? '',
          residence: household.residence ?? '',
          length_residency: household.length_residency ?? '',
          sex: household.sex ?? '',

          birthday: household.birthday
            ? String(household.birthday).slice(0, 10)
            : '',

          civil_status: household.civil_status ?? '',

          disability_present:
            normalizeYesNo(household.disability_present) === 'Yes'
              ? true
              : normalizeYesNo(household.disability_present) === 'No'
                ? false
                : null,

          highest_education: normalizeEducation(
            household.highest_education
          ),

          occupation: loadedOccupation,
          occupation_details: loadedOccupationDetails,

          contact_number: household.contact_number ?? '',
          religion: household.religion ?? '',
          monthly_income: household.monthly_income ?? '',
          created_at: household.created_at ?? '',
        });

        // Put the saved detail into the matching occupation slot.
        setOccupationDetails({
          'Self-employed':
            loadedOccupation === 'Self-employed'
              ? loadedOccupationDetails
              : '',
          Government:
            loadedOccupation === 'Government'
              ? loadedOccupationDetails
              : '',
          Private:
            loadedOccupation === 'Private'
              ? loadedOccupationDetails
              : '',
        });

        setMembers(loadedMembers);

        // Load household-level income-proof images.
        setIncomeProofLoading(true);

        try {
          const proofResponse = await api.get(
            `/households/${encodeURIComponent(editId)}/income-proofs`
          );

          setIncomeProofs(
            Array.isArray(proofResponse?.images)
              ? proofResponse.images
              : []
          );
        } catch (proofError) {
          console.error(
            'Could not load household income proofs:',
            proofError
          );

          setIncomeProofs([]);

          toast.error(
            'Household loaded, but income-proof images could not be loaded.'
          );
        } finally {
          setIncomeProofLoading(false);
        }
      } catch (err) {
        toast.error(
          err?.response?.data?.error ||
            err?.message ||
            'Failed to load household.'
        );
      }
    };

    loadHousehold();
  }, [editId]);

  // ============================================================
  // INPUT HANDLERS
  // ============================================================

  const set = (key) => (event) => {
    const value = event.target.value;
    setForm((previous) => ({ ...previous, [key]: value }));
  };

  const setM = (key) => (event) => {
    const value = event.target.value;
    setMember((previous) => ({ ...previous, [key]: value }));
  };

  const handleOccupationChange = (event) => {
    const occupation = event.target.value;

    setForm((previous) => ({
      ...previous,
      occupation,
      occupation_details: OCCUPATIONS_WITH_DETAILS.includes(occupation)
        ? occupationDetails[occupation] || ''
        : '',
    }));
  };

  const handleOccupationDetailsChange = (event) => {
    const value = event.target.value;
    const occupation = form.occupation;

    if (!OCCUPATIONS_WITH_DETAILS.includes(occupation)) return;

    setOccupationDetails((previous) => ({
      ...previous,
      [occupation]: value,
    }));

    setForm((previous) => ({
      ...previous,
      occupation_details: value,
    }));
  };

  // Member occupation: changing it clears details from another occupation.
  const handleMemberOccupationChange = (event) => {
    const occupation = event.target.value;

    setMember((previous) => ({
      ...previous,
      occupation,
      occupation_details: OCCUPATIONS_WITH_DETAILS.includes(occupation)
        ? previous.occupation === occupation
          ? previous.occupation_details
          : ''
        : '',
    }));
  };

  const resetMemberForm = () => {
    setMember({ ...EMPTY_MEMBER });
    setEditingMemberId(null);
    setEditingTemporaryMemberId(null);
  };

  // ============================================================
  // ADD / UPDATE MEMBER
  // ============================================================

  const addMember = async () => {
    const payload = buildMemberPayload(member);
    const problem = validateMemberPayload(payload);

    if (problem) {
      toast.error(problem);
      return;
    }

    setMemberBusy(true);

    try {
      if (editingMemberId) {
        // Update an existing saved member.
        const response = await api.put(
          `/households/members/${editingMemberId}`,
          payload
        );

        const updatedMember = response?.member || {
          ...payload,
          member_id: editingMemberId,
        };

        setMembers((previous) =>
          previous.map((item) =>
            String(item.member_id) === String(editingMemberId)
              ? { ...item, ...updatedMember }
              : item
          )
        );

        toast.success('Household member updated.');
      } else if (editingTemporaryMemberId) {
        // Update the selected unsaved member instead of adding a duplicate.
        setMembers((previous) =>
          previous.map((item) =>
            item.member_id === editingTemporaryMemberId
              ? { ...payload, member_id: editingTemporaryMemberId }
              : item
          )
        );

        toast.success('Temporary household member updated.');
      } else if (editId) {
        // Add a member to an existing household.
        const response = await api.post(
          `/households/${editId}/members`,
          payload
        );

        if (!response?.member) {
          throw new Error('The server did not return the saved member.');
        }

        setMembers((previous) => [...previous, response.member]);
        toast.success('Household member added.');
      } else {
        // Keep the member in the form until the household is saved.
        setMembers((previous) => [
          ...previous,
          {
            ...payload,
            member_id: `temp-${Date.now()}-${previous.length}`,
          },
        ]);

        toast.success('Member added to the form.');
      }

      resetMemberForm();
    } catch (err) {
      console.error('Failed to save household member:', err);
      toast.error(
        err?.response?.data?.error ||
          err?.message ||
          'Failed to save household member.'
      );
    } finally {
      setMemberBusy(false);
    }
  };

  const editMember = (item) => {
    const isTemporary = String(item.member_id).startsWith('temp-');

    setMember({
      full_name: item.full_name || '',
      relationship_hh: item.relationship_hh || '',
      birthday: item.birthday ? String(item.birthday).slice(0, 10) : '',
      sex: item.sex || '',
      civil_status: item.civil_status || '',
      education_attainment: normalizeEducation(item.education_attainment),
      occupation: item.occupation || '',
      occupation_details: cleanDetails(item.occupation_details),
      disability_present: normalizeYesNo(item.disability_present),
      monthly_income: item.monthly_income ?? '',
    });

    // Temporary members are edited locally, not through the API.
    setEditingMemberId(isTemporary ? null : item.member_id);
    setEditingTemporaryMemberId(isTemporary ? item.member_id : null);
  };

  const deleteMember = async (item) => {
    const confirmed = window.confirm(
      `Delete household member "${item.full_name || 'Unnamed member'}"?`
    );

    if (!confirmed) return;

    try {
      const isTemporary = String(item.member_id).startsWith('temp-');

      if (!isTemporary) {
        await api.delete(`/households/members/${item.member_id}`);
      }

      setMembers((previous) =>
        previous.filter(
          (m) => String(m.member_id) !== String(item.member_id)
        )
      );

      if (
        String(editingMemberId) === String(item.member_id) ||
        editingTemporaryMemberId === item.member_id
      ) {
        resetMemberForm();
      }

      toast.success('Household member deleted.');
    } catch (err) {
      console.error('Failed to delete household member:', err);
      toast.error(
        err?.response?.data?.error ||
          err?.message ||
          'Failed to delete household member.'
      );
    }
  };

  // ============================================================
  // INCOME-PROOF UPLOAD
  // ============================================================

  const uploadHouseholdIncomeProofs = async (householdId) => {
    if (!incomeProofFiles.length) return;

    const formData = new FormData();

    // Must be "files": the backend uses upload.array('files', 5).
    incomeProofFiles.forEach((file) => {
      formData.append('files', file);
    });

    setIncomeProofUploading(true);

    try {
      await api.postForm(
        `/households/${encodeURIComponent(householdId)}/income-proofs`,
        formData
      );

      const response = await api.get(
        `/households/${encodeURIComponent(householdId)}/income-proofs`
      );

      setIncomeProofs(
        Array.isArray(response?.images) ? response.images : []
      );

      setIncomeProofFiles([]);
    } catch (error) {
      console.error('Income-proof upload failed:', error);
      throw error;
    } finally {
      setIncomeProofUploading(false);
    }
  };

  // ============================================================
  // SAVE HOUSEHOLD
  // ============================================================

  const save = async (event) => {
    event.preventDefault();

    setBusy(true);

    try {
      // ------------------------------------------------------
      // VALIDATION
      // ------------------------------------------------------

      if (!form.surname.trim()) {
        toast.error('Please enter the household head name.');
        return;
      }

      if (!form.address.trim()) {
        toast.error('Please enter the household address.');
        return;
      }

      if (!form.purok) {
        toast.error('Please select a Purok.');
        return;
      }

      const selectedOccupation = form.occupation?.trim() || '';

      const selectedOccupationDetails =
        OCCUPATIONS_WITH_DETAILS.includes(selectedOccupation)
          ? occupationDetails[selectedOccupation]?.trim() || ''
          : '';

      if (
        OCCUPATIONS_WITH_DETAILS.includes(selectedOccupation) &&
        !selectedOccupationDetails
      ) {
        toast.error(
          `Please enter the occupation details for ${selectedOccupation}.`
        );
        return;
      }

      // Check staged members now, so the server cannot reject one
      // halfway through saving.
      if (!editId) {
        for (const staged of members) {
          const problem = validateMemberPayload(
            buildMemberPayload(staged)
          );

          if (problem) {
            toast.error(
              `Member "${staged.full_name || 'Unnamed'}": ${problem}`
            );
            return;
          }
        }
      }

      // ------------------------------------------------------
      // DUPLICATE CHECK
      // ------------------------------------------------------

      const duplicateCheck = await api.post(
        '/households/check-duplicate',
        {
          surname: form.surname.trim(),
          given_name: form.given_name.trim(),
          middle_name: form.middle_name.trim(),
          address: form.address.trim(),
          purok: form.purok,
          exclude_household_id: editId || savedHouseholdId || null,
        }
      );

      if (duplicateCheck?.duplicate) {
        toast.error('This household has already been entered!', {
          duration: 5000,
        });
        return;
      }

      // ------------------------------------------------------
      // PAYLOAD
      // ------------------------------------------------------

      const payload = {
        surname: form.surname.trim() || null,
        given_name: form.given_name.trim() || null,
        middle_name: form.middle_name.trim() || null,
        birth_place: form.birth_place.trim() || null,
        blood_type: form.blood_type || null,
        disability_details: form.disability_details.trim() || null,
        leading_illnesses: form.leading_illnesses.trim() || null,
        ethnicity: form.ethnicity.trim() || null,
        business: form.business.trim() || null,

        with_electricity: form.with_electricity || null,
        sanitary_toilet: form.sanitary_toilet || null,
        potable_water_supply: form.potable_water_supply || null,
        four_ps_member: form.four_ps_member || null,
        consent: form.consent || null,
        household_status: form.household_status || 'Active',
        family_position: form.family_position.trim() || null,

        family_number:
          form.family_number === '' || form.family_number == null
            ? null
            : Number(form.family_number),

        address: form.address.trim(),
        purok: form.purok,
        residence: form.residence || null,

        length_residency:
          form.length_residency === '' || form.length_residency == null
            ? null
            : Number(form.length_residency),

        sex: form.sex || null,
        birthday: form.birthday || null,
        age: form.birthday ? ageOrNull(form.birthday) : null,
        civil_status: form.civil_status || null,

        disability_present:
          form.disability_present === true
            ? true
            : form.disability_present === false
              ? false
              : null,

        highest_education: form.highest_education || null,

        occupation: selectedOccupation,
        occupation_details: selectedOccupationDetails,

        contact_number: form.contact_number.trim() || null,
        religion: form.religion.trim() || null,

        monthly_income:
          form.monthly_income === '' || form.monthly_income == null
            ? null
            : Number(form.monthly_income),
      };

      // ------------------------------------------------------
      // SAVE HOUSEHOLD
      // ------------------------------------------------------

      let householdId = editId || savedHouseholdId;

      if (householdId) {
        await api.put(`/households/${householdId}`, payload);
      } else {
        const result = await api.post('/households', payload);

        householdId =
          result?.household?.household_id ||
          result?.household_id ||
          result?.id;

        if (householdId) setSavedHouseholdId(householdId);
      }

      if (!householdId) {
        throw new Error(
          'Household was saved, but no household ID was returned by the server.'
        );
      }

      // Upload selected household income-proof images.
      if (incomeProofFiles.length > 0) {
        await uploadHouseholdIncomeProofs(householdId);
      }

      // ------------------------------------------------------
      // SAVE STAGED MEMBERS
      // Each saved member is removed from the staged list, so a
      // retry after a failure never creates duplicates.
      // ------------------------------------------------------

      if (!editId && members.length > 0) {
        for (const currentMember of [...members]) {
          const { member_id, ...memberData } = currentMember;

          await api.post(
            `/households/${householdId}/members`,
            buildMemberPayload(memberData)
          );

          setMembers((previous) =>
            previous.filter((m) => m.member_id !== member_id)
          );
        }
      }

      // ------------------------------------------------------
      // REFRESH RANDOM FOREST PREDICTION
      // ------------------------------------------------------

      let predictionUpdated = false;
      let predictionErrorMessage = '';

      try {
        const predictionResponse = await api.post(
          `/households/${encodeURIComponent(householdId)}/predict`
        );

        predictionUpdated = true;

        console.log(
          'Household vulnerability prediction refreshed:',
          predictionResponse
        );
      } catch (predictionError) {
        const errorData =
          predictionError?.response?.data ||
          predictionError?.data ||
          null;

        predictionErrorMessage =
          errorData?.error ||
          errorData?.message ||
          predictionError?.message ||
          'Unknown prediction error';

        console.error('Automatic vulnerability prediction failed:', {
          householdId,
          message: predictionError?.message,
          status: predictionError?.response?.status,
          response: errorData,
          error: predictionError,
        });
      }

      if (predictionUpdated) {
        toast.success(
          editId
            ? 'Household updated and vulnerability classification refreshed.'
            : 'Household saved and vulnerability classification generated.'
        );
      } else {
        toast.error(
          `Household saved, but classification failed: ${predictionErrorMessage}`,
          { duration: 8000 }
        );
      }

      navigate('/update');
    } catch (err) {
      toast.error(
        err?.response?.data?.error ||
          err?.message ||
          'Failed to save household.'
      );
    } finally {
      setBusy(false);
    }
  };

  // ============================================================
  // BULK CSV IMPORT
  // ============================================================

  const handleBulkMemberFile = async (event) => {
    const file = event.target.files?.[0];

    if (!file) return;

    try {
      if (!file.name.toLowerCase().endsWith('.csv')) {
        throw new Error('Please select a CSV file.');
      }

      const text = await file.text();
      const records = parseCSV(text);

      const validated = records.map((record, index) => {
        const errors = [];

        const fullName = record.full_name?.trim() || '';
        const incomeText = record.monthly_income?.trim() || '';
        const income = incomeText === '' ? null : Number(incomeText);

        if (!fullName) {
          errors.push('Full name is required.');
        }

        if (
          income !== null &&
          (!Number.isFinite(income) || income < 0)
        ) {
          errors.push(
            'Monthly income must be a valid non-negative number.'
          );
        }

        // Each of these must match an option exactly (ignoring case),
        // otherwise the value would be dropped silently.
        const occupation = matchOption(
          record.occupation,
          OCCUPATION_OPTIONS
        );
        if (record.occupation?.trim() && !occupation) {
          errors.push(`Unknown occupation "${record.occupation}".`);
        }

        const occupationDetailsValue =
          record.occupation_details?.trim() || '';
        if (
          OCCUPATIONS_WITH_DETAILS.includes(occupation) &&
          !occupationDetailsValue
        ) {
          errors.push(`Occupation details are required for ${occupation}.`);
        }

        const education = matchOption(
          normalizeEducation(record.education_attainment?.trim()),
          EDUCATION_OPTIONS
        );
        if (record.education_attainment?.trim() && !education) {
          errors.push(
            `Unknown education "${record.education_attainment}".`
          );
        }

        const civilStatus = matchOption(
          record.civil_status,
          MEMBER_CIVIL_STATUS_OPTIONS
        );
        if (record.civil_status?.trim() && !civilStatus) {
          errors.push(`Unknown civil status "${record.civil_status}".`);
        }

        const disability = normalizeYesNo(record.disability_present);
        if (record.disability_present?.trim() && !disability) {
          errors.push('Disability must be Yes or No.');
        }

        const sex = normalizeCSVGender(record.sex);
        if (record.sex?.trim() && !sex) {
          errors.push('Gender must be male or female.');
        }

        const birthday = normalizeCSVDate(record.birthday);
        if (record.birthday?.trim() && !birthday) {
          errors.push('Date of birth must be YYYY-MM-DD or DD/MM/YYYY.');
        }

        return {
          rowNumber: index + 2,
          valid: errors.length === 0,
          errors,
          member: {
            full_name: fullName,
            relationship_hh: record.relationship_hh || '',
            birthday,
            sex,
            civil_status: civilStatus,
            education_attainment: education,
            occupation,
            occupation_details: occupationDetailsValue,
            disability_present: disability,
            monthly_income: income,
          },
        };
      });

      setBulkPreview(validated);

      const invalidCount = validated.filter(
        (item) => !item.valid
      ).length;

      if (invalidCount) {
        toast.error(
          `${invalidCount} row(s) have errors. Correct them before importing.`
        );
      } else {
        toast.success(`${validated.length} member(s) ready to import.`);
      }
    } catch (error) {
      setBulkPreview([]);
      toast.error(error.message || 'Failed to read CSV file.');
    } finally {
      event.target.value = '';
    }
  };

  const importBulkMembers = async () => {
    if (!bulkPreview.length) return;

    if (bulkPreview.some((item) => !item.valid)) {
      toast.error('Please correct all invalid rows before importing.');
      return;
    }

    setBulkImportBusy(true);

    // Rows already saved are dropped from the preview, so pressing
    // "Confirm Import" again after a failure does not duplicate them.
    let remaining = [...bulkPreview];

    try {
      if (editId) {
        for (const item of bulkPreview) {
          const payload = buildMemberPayload(item.member);

          const response = await api.post(
            `/households/${editId}/members`,
            payload
          );

          if (!response?.member) {
            throw new Error(
              `The server did not return the saved member: ${payload.full_name}`
            );
          }

          setMembers((previous) => [...previous, response.member]);

          remaining = remaining.filter(
            (row) => row.rowNumber !== item.rowNumber
          );
        }
      } else {
        // New household: stage members until the household is saved.
        const staged = bulkPreview.map((item, index) => ({
          ...buildMemberPayload(item.member),
          member_id: `temp-bulk-${Date.now()}-${index}`,
        }));

        setMembers((previous) => [...previous, ...staged]);
        remaining = [];
      }

      setBulkPreview([]);
      toast.success('Bulk household-member import completed.');
    } catch (error) {
      console.error('Bulk member import failed:', error);

      setBulkPreview(remaining);

      toast.error(
        error?.response?.data?.error ||
          error?.message ||
          'Bulk member import failed.'
      );
    } finally {
      setBulkImportBusy(false);
    }
  };

  // ============================================================
  // RENDER
  // ============================================================

  const isEditingMember = Boolean(
    editingMemberId || editingTemporaryMemberId
  );

  return (
    <form onSubmit={save} className="space-y-6 max-w-8xl mx-auto">
      <div className="mt-5 pt-5">
        <PageHeader
          title="Household & Residence Information"
          subtitle={
            editId
              ? 'Update household and residence information.'
              : 'Input household and residence information into the system.'
          }
        />
      </div>

      <div className="bg-gray-290 rounded-lg border border-gray-300 shadow-sm p-10">
        {/* ====================================================
            HOUSEHOLD INFORMATION
        ==================================================== */}

        <div className="bg-white rounded-lg border-r-5 border-b-5 border-gray-300 shadow-xl p-6">
          <div className="grid md:grid-cols-2 gap-x-10 gap-y-5">
            <Row label="Surname">
              <input
                className={textCls}
                value={form.surname}
                onChange={set('surname')}
                placeholder="Enter surname"
              />
            </Row>

            <Row label="Given Name">
              <input
                className={textCls}
                value={form.given_name}
                onChange={set('given_name')}
                placeholder="Enter given name"
                required
              />
            </Row>

            <Row label="Middle Name">
              <input
                className={textCls}
                value={form.middle_name}
                onChange={set('middle_name')}
                placeholder="Enter middle name"
              />
            </Row>

            <Row label="Birth Place">
              <input
                className={textCls}
                value={form.birth_place}
                onChange={set('birth_place')}
                placeholder="Enter birth place"
              />
            </Row>

            <Row label="Blood Type">
              <Select
                value={form.blood_type}
                onChange={set('blood_type')}
              >
                <option value="">Select Blood Type</option>
                {BLOOD_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </Select>
            </Row>

            <Row label="Family Position">
              <input
                className={textCls}
                value={form.family_position}
                onChange={set('family_position')}
                placeholder="Enter family position"
              />
            </Row>

            <Row label="Address">
              <input
                className={textCls}
                value={form.address}
                onChange={set('address')}
                placeholder="Enter address"
                required
              />
            </Row>

            <Row label="Family Number">
              <input
                className={textCls}
                type="number"
                min="1"
                value={form.family_number}
                onChange={set('family_number')}
                required
                placeholder="Enter family number"
              />
            </Row>

            <Row label="Purok">
              <Select
                value={form.purok}
                onChange={set('purok')}
                required
              >
                <option value="">Select Purok</option>

                {PUROKS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Row>

            <Row label="Length Residency (years)">
              <input
                className={textCls}
                type="number"
                min="0"
                value={form.length_residency}
                onChange={set('length_residency')}
                placeholder="Enter years residency"
              />
            </Row>

            <RadioGroup
              label="Residence"
              name="residence"
              value={form.residence}
              options={[
                { label: 'Owner', value: 'Owner' },
                { label: 'Renter', value: 'Renter' },
                { label: 'Sharer', value: 'Sharer' },
                { label: 'Caretaker', value: 'Caretaker' },
              ]}
              onChange={(value) =>
                setForm((previous) => ({
                  ...previous,
                  residence: value,
                  house_owner: value === 'Owner',
                  renter: value === 'Renter',
                  sharer: value === 'Sharer',
                  caretaker: value === 'Caretaker',
                }))
              }
            />

            <RadioGroup
              label="Gender"
              name="sex"
              value={form.sex}
              options={[
                { label: 'Female', value: 'female' },
                { label: 'Male', value: 'male' },
                { label: 'Not Specified', value: 'not specified' },
              ]}
              onChange={(value) =>
                setForm((previous) => ({ ...previous, sex: value }))
              }
            />

            <RadioGroup
              label="Household Status"
              name="household_status"
              value={form.household_status}
              options={[
                { label: 'Active', value: 'Active' },
                { label: 'Inactive', value: 'Inactive' },
              ]}
              onChange={(value) =>
                setForm((previous) => ({
                  ...previous,
                  household_status: value,
                }))
              }
            />

            <Row label="Date of Birth">
              <input
                className={textCls}
                type="date"
                value={form.birthday}
                onChange={set('birthday')}
              />
            </Row>

            <Row label="Age">
              <input
                className={textCls}
                type="number"
                value={calculateAge(form.birthday)}
                readOnly
                placeholder="Age"
              />
            </Row>

            <Row label="Status">
              <Select
                value={form.civil_status}
                onChange={set('civil_status')}
              >
                <option value="">Not specified</option>
                {HOUSEHOLD_CIVIL_STATUS_OPTIONS.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </Select>
            </Row>

            <Row label="Disability Present">
              <Select
                value={
                  form.disability_present === true
                    ? 'Yes'
                    : form.disability_present === false
                      ? 'No'
                      : ''
                }
                onChange={(event) => {
                  const value = event.target.value;

                  setForm((previous) => ({
                    ...previous,
                    disability_present:
                      value === 'Yes'
                        ? true
                        : value === 'No'
                          ? false
                          : null,
                    disability_details:
                      value === 'Yes'
                        ? previous.disability_details || ''
                        : '',
                  }));
                }}
              >
                <option value="">Not specified</option>
                <option value="Yes">Yes</option>
                <option value="No">No</option>
              </Select>
            </Row>

            {form.disability_present && (
              <Row label="Disability Details">
                <input
                  type="text"
                  className={textCls}
                  value={form.disability_details || ''}
                  onChange={set('disability_details')}
                  placeholder="Enter disability details"
                  required
                />
              </Row>
            )}

            <Row label="Leading Illnesses">
              <input
                className={textCls}
                value={form.leading_illnesses}
                onChange={set('leading_illnesses')}
                placeholder="Optional; enter only if reported"
              />
            </Row>

            <Row label="Ethnicity">
              <input
                className={textCls}
                value={form.ethnicity}
                onChange={set('ethnicity')}
                placeholder="Enter only None or N/A if there is no available"

              />
            </Row>

            <Row label="Business">
              <input
                className={textCls}
                value={form.business}
                onChange={set('business')}
                placeholder="Business or livelihood, if any"
              />
            </Row>

            <Row label="Education">
              <Select
                value={form.highest_education}
                onChange={set('highest_education')}
              >
                <option value="">Select Education</option>
                {EDUCATION_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Row>

            <Row label="Contact Number">
              <input
                className={textCls}
                value={form.contact_number}
                onChange={set('contact_number')}
                placeholder="Enter contact number"
              />
            </Row>

            <Row label="Occupation">
              <Select
                value={form.occupation}
                onChange={handleOccupationChange}
                required
              >
                <option value="">Select Occupation</option>
                {OCCUPATION_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Row>

            {OCCUPATIONS_WITH_DETAILS.includes(form.occupation) && (
              <Row
                label={
                  form.occupation === 'Self-employed'
                    ? 'Self-employed'
                    : form.occupation === 'Government'
                      ? 'Government Position'
                      : 'Private Position'
                }
              >
                <input
                  type="text"
                  className={textCls}
                  value={occupationDetails[form.occupation] || ''}
                  onChange={handleOccupationDetailsChange}
                  required
                />
              </Row>
            )}

            <Row label="Religion">
              <input
                className={textCls}
                value={form.religion}
                onChange={set('religion')}
                placeholder="Enter religion"
              />
            </Row>

            <YesNoUnknown
              label="With Electricity"
              value={form.with_electricity}
              onChange={set('with_electricity')}
            />

            <YesNoUnknown
              label="Sanitary Toilet"
              value={form.sanitary_toilet}
              onChange={set('sanitary_toilet')}
            />

            <YesNoUnknown
              label="Potable Water Supply"
              value={form.potable_water_supply}
              onChange={set('potable_water_supply')}
            />

            <YesNoUnknown
              label="4Ps Member"
              value={form.four_ps_member}
              onChange={set('four_ps_member')}
            />

            <YesNoUnknown
              label="Consent"
              value={form.consent}
              onChange={set('consent')}
            />

            <Row label="Household Monthly Income (₱)">
              <input
                className={textCls}
                type="number"
                min="0"
                step="0.01"
                value={form.monthly_income}
                onChange={set('monthly_income')}
                placeholder="Enter total household monthly income"
              />
            </Row>

            {/* ================================================
                HOUSEHOLD INCOME PROOF
            ================================================ */}

            <div className="md:col-span-2 rounded-lg border border-gray-200 bg-gray-50 p-4">
              <div className="flex items-center justify-between gap-3 mb-3">
                <div>
                  <h4 className="font-semibold text-xl text-gray-800">
                    Household Income Proof
                  </h4>

                  <p className="text-lg text-gray-500">
                    Upload supporting documents showing household income.
                  </p>
                </div>

                <span className="text-sm font-medium text-gray-600">
                  {incomeProofs.length + incomeProofFiles.length} image(s)
                </span>
              </div>

              <div className="mb-4">
                <label className="block text-lg font-semibold text-gray-700 mb-2">
                  Select Income-Proof Images
                </label>

                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handleIncomeProofSelection}
                  disabled={incomeProofUploading || incomeProofLoading}
                  className="block w-full text-lg text-gray-700
                    file:mr-4 file:py-2 file:px-4
                    file:rounded-md file:border-0
                    file:bg-[#6E2430] file:text-white
                    hover:file:bg-[#57202A]
                    cursor-pointer"
                />
              </div>

              {incomeProofLoading ? (
                <p className="text-lg text-gray-500 py-3">
                  Loading uploaded images...
                </p>
              ) : incomeProofs.length > 0 ? (
                <>
                  <h5 className="font-semibold text-lg text-gray-700 mb-2">
                    Previously Uploaded Images
                  </h5>

                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-4">
                    {incomeProofs.map((image) => (
                      <div
                        key={image.path}
                        className="rounded-lg border border-gray-200 bg-white overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => setPreviewImage(image.url)}
                          className="block w-full cursor-zoom-in"
                        >
                          <img
                            src={image.url}
                            alt={image.name || 'Household income proof'}
                            className="w-full h-36 object-cover hover:opacity-90 transition"
                          />
                        </button>

                        <div className="p-2">
                          <p className="text-sm text-gray-600 truncate">
                            {image.name || 'Income proof'}
                          </p>
                          <p className="text-xs text-gray-400">
                            Click to enlarge
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-sm text-gray-500 mb-3">
                  No previously uploaded income-proof images.
                </p>
              )}

              {incomeProofFiles.length > 0 && (
                <div className="mt-4">
                  <h4 className="mb-2 font-semibold">
                    New Images to Upload
                  </h4>

                  <p className="text-sm text-gray-500 mb-3">
                    Click an image to enlarge it. You can also remove
                    selected images.
                  </p>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {incomeProofFiles.map((file, index) => (
                      <div
                        key={`${file.name}-${index}`}
                        className="relative border rounded-lg p-2 bg-white shadow-sm"
                      >
                        <button
                          type="button"
                          onClick={() => removeIncomeProofFile(index)}
                          className="absolute top-2 right-2 z-10 bg-red-600 hover:bg-red-700 text-white rounded-full w-7 h-7 flex items-center justify-center shadow"
                          title="Remove image"
                        >
                          ×
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setPreviewImage(newImagePreviewUrls[index])
                          }
                          className="block w-full cursor-zoom-in"
                          title="Click to enlarge"
                        >
                          <img
                            src={newImagePreviewUrls[index]}
                            alt={`Income proof ${index + 1}`}
                            className="w-full h-32 object-cover rounded-md"
                          />
                        </button>

                        <p className="text-xs text-gray-600 mt-2 break-words">
                          {file.name}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {incomeProofUploading && (
                <p className="text-sm text-blue-600 mt-3">
                  Uploading income-proof images...
                </p>
              )}
            </div>
          </div>
        </div>

        {/* ====================================================
            HOUSEHOLD MEMBERS
        ==================================================== */}

        <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-6 mt-6">
          <h3 className="text-xl font-bold text-ink mb-4">
            Household Members
          </h3>

          {/* ---------------- BULK IMPORT ---------------- */}

          <div className="mb-5 rounded-lg border border-gray-200 bg-gray-50 p-4">
            <h4 className="font-semibold text-lg text-gray-800">
              Bulk Register Household Members
            </h4>

            <p className="text-lg text-gray-600 mt-1 mb-1">
              Import multiple household members using a CSV file.
            </p>

            <p className="text-sm text-gray-500 mb-3">
              Columns: full_name (required), relationship_hh, birthday,
              sex, civil_status
            </p>

            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleBulkMemberFile}
              className="block w-full text-xl"
            />

            {bulkPreview.length > 0 && (
              <div className="mt-4">
                <h5 className="font-semibold mb-2">
                  Import Preview ({bulkPreview.length} rows)
                </h5>

                <div className="max-h-64 overflow-auto border rounded bg-white">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-100 sticky top-0">
                      <tr>
                        <th className="p-2 text-left">CSV Row</th>
                        <th className="p-2 text-left">Full Name</th>
                        <th className="p-2 text-left">Gender</th>
                        <th className="p-2 text-left">Date of Birth</th>
                        <th className="p-2 text-left">Occupation</th>
                        <th className="p-2 text-left">Status</th>
                        <th className="p-2 text-left">Error</th>
                      </tr>
                    </thead>

                    <tbody>
                      {bulkPreview.map((item) => (
                        <tr key={item.rowNumber} className="border-t">
                          <td className="p-2">{item.rowNumber}</td>
                          <td className="p-2">
                            {item.member.full_name || '—'}
                          </td>
                          <td className="p-2">
                            {item.member.sex || '—'}
                          </td>
                          <td className="p-2">
                            {item.member.birthday || '—'}
                          </td>
                          <td className="p-2">
                            {item.member.occupation
                              ? item.member.occupation_details
                                ? `${item.member.occupation} (${item.member.occupation_details})`
                                : item.member.occupation
                              : '—'}
                          </td>
                          <td className="p-2">
                            {item.valid ? 'Valid' : 'Invalid'}
                          </td>
                          <td className="p-2 text-red-600">
                            {item.errors.join(' ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex gap-2 mt-3">
                  <Button
                    type="button"
                    onClick={importBulkMembers}
                    disabled={
                      bulkImportBusy ||
                      bulkPreview.some((item) => !item.valid)
                    }
                  >
                    {bulkImportBusy ? 'Importing…' : 'Confirm Import'}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setBulkPreview([])}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* ---------------- MEMBER FORM ---------------- */}

          <div className="grid md:grid-cols-3 gap-3 mb-3">
            <Input
              label="Full Name"
              value={member.full_name || ''}
              onChange={setM('full_name')}
              placeholder = "Enter Fullname"
            />

            <Input
              label="Relationship"
              value={member.relationship_hh || ''}
              onChange={setM('relationship_hh')}
              placeholder = "Enter relationship to household"

            />

            <Input
              label="Date of Birth"
              type="date"
              value={member.birthday || ''}
              onChange={setM('birthday')}
            />

            <Input
              label="Age"
              type="number"
              value={calculateAge(member.birthday)}
              readOnly
              placeholder = "Age"
            />

            <MemberSelect
              label="Gender"
              value={member.sex || ''}
              onChange={setM('sex')}
            >
              <option value="">Select gender</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </MemberSelect>

            <MemberSelect
              label="Civil Status"
              value={member.civil_status || ''}
              onChange={setM('civil_status')}
            >
              <option value="">Select civil status</option>
              {MEMBER_CIVIL_STATUS_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </MemberSelect>

            <MemberSelect
              label="Educational Attainment"
              value={member.education_attainment || ''}
              onChange={setM('education_attainment')}
            >
              <option value="">Select Education</option>
              {EDUCATION_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </MemberSelect>

            <MemberSelect
              label="Occupation"
              value={member.occupation || ''}
              onChange={handleMemberOccupationChange}
            >
              <option value="">Select Occupation</option>
              {OCCUPATION_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </MemberSelect>

            {OCCUPATIONS_WITH_DETAILS.includes(member.occupation) && (
              <Input
                label={
                  member.occupation === 'Self-employed'
                    ? 'Self-employed (what kind?)'
                    : member.occupation === 'Government'
                      ? 'Government Position'
                      : 'Private Position'
                }
                value={member.occupation_details || ''}
                onChange={setM('occupation_details')}
              />
            )}

            <Input
              label="Monthly Income (₱)"
              type="number"
              min="0"
              step="0.01"
              value={member.monthly_income ?? ''}
              onChange={setM('monthly_income')}
              placeholder = "Enter monthly income"
            />

            <MemberSelect
              label="Disability"
              value={normalizeYesNo(member.disability_present)}
              onChange={setM('disability_present')}
            >
              <option value="">Not specified</option>
              <option value="No">No</option>
              <option value="Yes">Yes</option>
            </MemberSelect>

            <div className="flex items-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={addMember}
                disabled={memberBusy}
              >
                {memberBusy
                  ? 'Saving…'
                  : isEditingMember
                    ? 'Save Member Changes'
                    : '+ Add Member'}
              </Button>

              {isEditingMember && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={resetMemberForm}
                >
                  Cancel Edit
                </Button>
              )}
            </div>
          </div>

          {/* ---------------- MEMBER LIST ---------------- */}

          {members.length > 0 && (
            <ul className="mt-3 space-y-2 text-base">
              {members.map((m) => (
                <li
                  key={m.member_id}
                  className="border border-gray-100 rounded px-3 py-3 text-muted"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <strong className="text-ink">
                        {m.full_name || 'Unnamed member'}
                      </strong>

                      <div className="text-sm text-gray-600 mt-1">
                        Relationship: {m.relationship_hh || '—'} · Age:{' '}
                        {calculateAge(m.birthday) !== ''
                          ? calculateAge(m.birthday)
                          : m.age ?? '—'}{' '}
                        · Sex: {m.sex || '—'} · Civil Status:{' '}
                        {m.civil_status || '—'}
                      </div>

                      <div className="text-sm text-gray-600">
                        Education:{' '}
                        {normalizeEducation(m.education_attainment) ||
                          '—'}{' '}
                        · Occupation: {m.occupation || '—'}
                        {cleanDetails(m.occupation_details)
                          ? ` (${cleanDetails(m.occupation_details)})`
                          : ''}{' '}
                        · Disability:{' '}
                        {normalizeYesNo(m.disability_present) ||
                          'Not specified'}
                      </div>
                    </div>

                    <div className="flex shrink-0 gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => editMember(m)}
                      >
                        Edit
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => deleteMember(m)}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* ====================================================
            SAVE
        ==================================================== */}

        <div className="flex justify-end mt-6">
          <Button type="submit" disabled={busy}>
            {busy ? 'Saving…' : editId ? 'Save Changes' : 'Save'}
          </Button>
        </div>

        {/* Image enlargement modal */}
        {previewImage && (
          <div
            className="fixed inset-0 z-[9999] bg-black/90 flex items-center justify-center p-4"
            onClick={() => setPreviewImage(null)}
          >
            <button
              type="button"
              onClick={() => setPreviewImage(null)}
              className="absolute top-5 right-6 text-white text-5xl font-bold hover:text-gray-300 z-50"
              title="Close preview"
            >
              ×
            </button>

            <img
              src={previewImage}
              alt="Enlarged household income proof"
              className="max-w-full max-h-[90vh] object-contain rounded-lg"
              onClick={(event) => event.stopPropagation()}
            />
          </div>
        )}
      </div>
    </form>
  );
}