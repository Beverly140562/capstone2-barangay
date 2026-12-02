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
    (
      today.getMonth() + 1 === month &&
      today.getDate() < day
    );

  if (birthdayHasNotOccurred) {
    age -= 1;
  }

  if (age < 0 || age > 120) return '';

  return age;
};

// ============================================================
// OCCUPATIONS THAT HAVE DETAILS
// ============================================================

const OCCUPATIONS_WITH_DETAILS = [
  'Self-employed',
  'Government',
  'Private'
];

const MAX_INCOME_PROOF_SIZE = 5 * 1024 * 1024;

const ALLOWED_INCOME_PROOF_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
];

// ============================================================
// DEFAULT HOUSEHOLD FORM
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


// ============================================================
// DEFAULT MEMBER FORM
// ============================================================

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


// ============================================================
// PUROKS
// ============================================================

const PUROKS = [
  ['1', 'Purok 1'],
  ['1-A','Purok 1-A'],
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
// FORM ROW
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

const normalizeCSVDate = (value) => {
  if (!value) return '';

  const text = String(value).trim();

  // Already in YYYY-MM-DD format
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return text;
  }

  // Convert DD/MM/YYYY to YYYY-MM-DD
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
    } else if (
      (char === '\n' || char === '\r') &&
      !insideQuotes
    ) {
      if (char === '\r' && next === '\n') i++;

      row.push(value.trim());

      if (row.some((cell) => cell !== '')) {
        rows.push(row);
      }

      row = [];
      value = '';
    } else {
      value += char;
    }
  }

  row.push(value.trim());

  if (row.some((cell) => cell !== '')) {
    rows.push(row);
  }

  if (rows.length < 2) {
    throw new Error('The CSV file has no member records.');
  }

  const headers = rows[0].map((header) =>
  header.replace(/^\uFEFF/, '').trim().toLowerCase()
);

// Validate the required CSV column
if (!headers.includes('full_name')) {
  throw new Error(
    'The CSV file must contain a full_name column.'
  );
}

// Convert CSV rows into records
return rows.slice(1).map((values) => {
  const record = {};

  headers.forEach((header, index) => {
    record[header] = values[index] || '';
  });

  return record;
});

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
  // Retain the newly created ID if a later proof upload fails, preventing duplicate households on retry.
  const [savedHouseholdId, setSavedHouseholdId] = useState(null);

  const [busy, setBusy] = useState(false);
  const [memberBusy, setMemberBusy] = useState(false);

  const [editingMemberId, setEditingMemberId] = useState(null);

  const [bulkPreview, setBulkPreview] = useState([]);
const [bulkImportBusy, setBulkImportBusy] = useState(false);


  // ============================================================
  // OCCUPATION DETAILS
  //
  // Each occupation has its own details.
  //
  // Example:
  // Private     -> Construction Worker
  // Government  -> Barangay Employee
  // Self-employed -> Sari-sari Store
  // ============================================================

  const [occupationDetails, setOccupationDetails] = useState({
    'Self-employed': '',
    Government: '',
    Private: '',
  });


  // ============================================================
  // COMMON INPUT CLASS
  // ============================================================

  const textCls =
    'w-full rounded-md border border-gray-300 px-3 py-2 text-lg text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-brand';


 
const handleIncomeProofSelection = (event) => {
  const selectedFiles = Array.from(event.target.files || []);

  if (!selectedFiles.length) return;

  const validFiles = [];

  for (const file of selectedFiles) {
    if (!ALLOWED_INCOME_PROOF_TYPES.includes(file.type)) {
      toast.error(
        `${file.name}: Only JPG, PNG, and WEBP images are allowed.`
      );
      continue;
    }

    if (file.size > MAX_INCOME_PROOF_SIZE) {
      toast.error(`${file.name}: Image must not exceed 5 MB.`);
      continue;
    }

    if (file.size === 0) {
      toast.error(`${file.name}: The image file is empty.`);
      continue;
    }

    validFiles.push(file);
  }

  setIncomeProofFiles((previous) => [
    ...previous,
    ...validFiles,
  ]);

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

      setOccupationDetails({
        'Self-employed': '',
        Government: '',
        Private: '',
      });

      return;
    }



    const loadHousehold = async () => {
      try {
        const data = await api.get(
          `/households/${editId}`
        );

        const household =
          data?.household || {};

        const loadedMembers =
          Array.isArray(data?.members)
            ? data.members
            : [];


        // --------------------------------------------------------
        // LOAD OCCUPATION DETAILS
        //
        // Important:
        // The saved detail belongs to the currently selected
        // occupation.
        // --------------------------------------------------------

        const loadedOccupation =
          household.occupation ?? '';

        const loadedOccupationDetails =
          household.occupation_details ?? '';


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
          household_status:
            household.household_status ?? 'Active',
          family_position:
            household.family_position ?? '',

          family_number:
            household.family_number ?? '',

          address:
            household.address ?? '',

          purok:
            household.purok ?? '',

          residence: household.residence ?? '',

          length_residency:
            household.length_residency ?? '',


          sex:
            household.sex ?? '',

        

          birthday:
            household.birthday
              ? String(
                  household.birthday
                ).slice(0, 10)
              : '',

          civil_status:
            household.civil_status ?? '',

          disability_present:
  household.disability_present === null ||
  household.disability_present === undefined ||
  household.disability_present === ''
    ? null
    : household.disability_present === true ||
      String(household.disability_present).toLowerCase() === 'true' ||
      String(household.disability_present) === '1',

          highest_education:
            household.highest_education ?? '',

          occupation:
            loadedOccupation,

          occupation_details:
            loadedOccupationDetails,

          contact_number:
            household.contact_number ?? '',

          religion:
            household.religion ?? '',

          monthly_income:
            household.monthly_income ?? '',

          created_at:
            household.created_at ?? ''
        });


        // --------------------------------------------------------
        // Put the saved detail into the correct occupation.
        // --------------------------------------------------------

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
  // HOUSEHOLD INPUT HANDLER
  // ============================================================

  const set = (key) => (event) => {
    const value = event.target.value;

    setForm((previous) => ({
      ...previous,
      [key]: value
    }));
  };


  // ============================================================
  // MEMBER INPUT HANDLER
  // ============================================================

  const setM = (key) => (event) => {
    const value = event.target.value;

    setMember((previous) => ({
      ...previous,
      [key]: value
    }));
  };


  // ============================================================
  // HOUSEHOLD OCCUPATION CHANGE
  // ============================================================

  const handleOccupationChange = (event) => {
    const occupation = event.target.value;

    setForm((previous) => ({
      ...previous,
      occupation,
      occupation_details:
        OCCUPATIONS_WITH_DETAILS.includes(occupation)
          ? occupationDetails[occupation] || ''
          : ''
    }));
  };


  // ============================================================
  // HOUSEHOLD OCCUPATION DETAILS CHANGE
  // ============================================================

  const handleOccupationDetailsChange = (event) => {
    const value = event.target.value;

    const occupation = form.occupation;

    if (!OCCUPATIONS_WITH_DETAILS.includes(occupation)) {
      return;
    }

    // Save details separately for the selected occupation.
    setOccupationDetails((previous) => ({
      ...previous,
      [occupation]: value
    }));

    // Also keep form state synchronized.
    setForm((previous) => ({
      ...previous,
      occupation_details: value
    }));
  };


  // ============================================================
  // ADD MEMBER
  // ============================================================

  
const addMember = async () => {
  if (!member.full_name.trim()) {
    toast.error('Please enter the member full name.');
    return;
  }

  setMemberBusy(true);

  try {
    const occupation = member.occupation?.trim() || '';

    const payload = {
      full_name: member.full_name.trim(),
      relationship_hh: member.relationship_hh || null,
      birthday: member.birthday || null,
      sex: member.sex || null,
      civil_status: member.civil_status || null,
      education_attainment: member.education_attainment || null,
      occupation,
      occupation_details:
        OCCUPATIONS_WITH_DETAILS.includes(occupation)
          ? member.occupation_details?.trim() || ''
          : '',
      disability_present: member.disability_present || null,
      monthly_income:
  member.monthly_income === '' ||
  member.monthly_income == null
    ? null
    : Number(member.monthly_income),
    };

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
      // Keep the member temporarily until the new household is saved.
      setMembers((previous) => [
        ...previous,
        {
          ...payload,
          member_id: `temp-${Date.now()}-${previous.length}`,
        },
      ]);

      toast.success('Member added to the form.');
    }

    setMember({ ...EMPTY_MEMBER });
    setEditingMemberId(null);
    setEditingTemporaryMemberId(null);
  } catch (err) {
    console.error('Failed to save household member:', err);
    toast.error(err?.message || 'Failed to save household member.');
  } finally {
    setMemberBusy(false);
  }
};


const editMember = (item) => {
  setMember({
    full_name: item.full_name || '',
    relationship_hh: item.relationship_hh || '',
    birthday: item.birthday
      ? String(item.birthday).slice(0, 10)
      : '',
    sex: item.sex || '',
    civil_status: item.civil_status || '',
    education_attainment: item.education_attainment || '',
    occupation: item.occupation || '',
    occupation_details: item.occupation_details || '',
    disability_present: item.disability_present || '',
    monthly_income: item.monthly_income ?? '',
  });

  // Temporary members are edited locally, not through the API.
  setEditingMemberId(
    String(item.member_id).startsWith('temp-')
      ? null
      : item.member_id
  );

  // Remember which temporary member is being edited.
  setEditingTemporaryMemberId(
    String(item.member_id).startsWith('temp-')
      ? item.member_id
      : null
  );
};

const [editingTemporaryMemberId, setEditingTemporaryMemberId] =
  useState(null);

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
      setMember({ ...EMPTY_MEMBER });
      setEditingMemberId(null);
      setEditingTemporaryMemberId(null);
    }

    toast.success('Household member deleted.');
  } catch (err) {
    console.error('Failed to delete household member:', err);
    toast.error(err?.message || 'Failed to delete household member.');
  }
};

const uploadHouseholdIncomeProofs = async (householdId) => {
  if (!incomeProofFiles.length) return;

  const formData = new FormData();

  // Must be "files" because the backend uses upload.array('files', 5).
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

      // --------------------------------------------------------
      // VALIDATION
      // --------------------------------------------------------

      if (!form.surname.trim()) {
        toast.error(
          'Please enter the household head name.'
        );

        setBusy(false);
        return;
      }


      if (!form.address.trim()) {
        toast.error(
          'Please enter the household address.'
        );

        setBusy(false);
        return;
      }


      if (!form.purok) {
        toast.error(
          'Please select a Purok.'
        );

        setBusy(false);
        return;
      }


      // --------------------------------------------------------
      // OCCUPATION
      // --------------------------------------------------------

      const selectedOccupation =
        form.occupation?.trim() || '';


      const selectedOccupationDetails =
        OCCUPATIONS_WITH_DETAILS.includes(
          selectedOccupation
        )
          ? occupationDetails[selectedOccupation]
              ?.trim() || ''
          : '';


          // --------------------------------------------------------
// CHECK FOR DUPLICATE HOUSEHOLD
// --------------------------------------------------------


const duplicateCheck = await api.post('/households/check-duplicate', {
  surname: form.surname.trim(),
  given_name: form.given_name.trim(),
  middle_name: form.middle_name.trim(),
  address: form.address.trim(),
  purok: form.purok,
  exclude_household_id: editId || savedHouseholdId || null,
});

if (duplicateCheck?.duplicate) {
  toast.error('This household has already been entered!', {
    duration: 5000,
  });
  return;
}


      // --------------------------------------------------------
      // DATABASE PAYLOAD
      // --------------------------------------------------------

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
        household_status:
          form.household_status || 'Active',
        family_position:
          form.family_position.trim() || null,

        family_number:
  form.family_number === '' ||
  form.family_number == null
    ? null
    : Number(form.family_number),

        address:
          form.address.trim(),

        purok:
          form.purok,

        residence:
          form.residence || null,

        length_residency:
  form.length_residency === '' ||
  form.length_residency == null
    ? null
    : Number(form.length_residency),


        sex:
  form.sex || null,

        birthday:
          form.birthday || null,

        civil_status:
          form.civil_status || null,

        disability_present:
  form.disability_present === true
    ? true
    : form.disability_present === false
      ? false
      : null,

        highest_education:
          form.highest_education || null,

        occupation:
          selectedOccupation,

        occupation_details:
          selectedOccupationDetails,

        contact_number:
          form.contact_number.trim() || null,

        religion:
          form.religion.trim() || null,

        monthly_income:
          form.monthly_income === '' ||
          form.monthly_income == null
            ? null
            : Number(form.monthly_income)
        
      };


      // --------------------------------------------------------
      // SAVE HOUSEHOLD
      // --------------------------------------------------------

      let householdId = editId || savedHouseholdId;


      if (householdId) {

        await api.put(
          `/households/${householdId}`,
          payload
        );

      } else {

        const result = await api.post(
          '/households',
          payload
        );

        householdId =
          result?.household?.household_id ||
          result?.household_id ||
          result?.id;
        if (householdId) setSavedHouseholdId(householdId);
      }


      // --------------------------------------------------------
      // CHECK HOUSEHOLD ID
      // --------------------------------------------------------

      if (!householdId) {
        throw new Error(
          'Household was saved, but no household ID was returned by the server.'
        );
      }

      // Upload selected household income-proof images.
if (incomeProofFiles.length > 0) {
  await uploadHouseholdIncomeProofs(householdId);
}


      // --------------------------------------------------------
      // SAVE TEMPORARY MEMBERS
      // --------------------------------------------------------

      if (
        !editId &&
        members.length > 0
      ) {

        for (const currentMember of members) {

          const {
            member_id,
            ...memberData
          } = currentMember;


          const memberOccupation =
            memberData.occupation?.trim() || '';


          const memberPayload = {

            full_name:
              memberData.full_name?.trim(),

            relationship_hh:
              memberData.relationship_hh?.trim() ||
              null,

            birthday:
              memberData.birthday || null,


            sex: memberData.sex || null,
civil_status: memberData.civil_status || null,

            education_attainment:
              memberData.education_attainment?.trim() ||
              null,

            occupation:
              memberOccupation,

            occupation_details:
              OCCUPATIONS_WITH_DETAILS.includes(
                memberOccupation
              )
                ? memberData.occupation_details?.trim() || ''
                : '',

            disability_present:
              memberData.disability_present?.trim() ||
              null,

            monthly_income:
              memberData.monthly_income === '' ||
              memberData.monthly_income == null
                ? null
                : Number(memberData.monthly_income)
          };


          await api.post(
            `/households/${householdId}/members`,
            memberPayload
          );
        }
      }

// --------------------------------------------------------
// AUTOMATICALLY REFRESH RANDOM FOREST PREDICTION
// --------------------------------------------------------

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

  console.error(
    'Automatic vulnerability prediction failed:',
    {
      householdId,
      message: predictionError?.message,
      status: predictionError?.response?.status,
      response: errorData,
      error: predictionError,
    }
  );
}

// --------------------------------------------------------
// SAVE RESULT
// --------------------------------------------------------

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
      const fullName = record.full_name?.trim() || '';
      const incomeText = record.monthly_income?.trim() || '';

      const income =
        incomeText === ''
          ? null
          : Number(incomeText);

      const errors = [];

      if (!fullName) {
        errors.push('Full name is required.');
      }

      if (
        income !== null &&
        (!Number.isFinite(income) || income < 0)
      ) {
        errors.push('Monthly income must be a valid non-negative number.');
      }

      return {
        rowNumber: index + 2,
        valid: errors.length === 0,
        errors,
        member: {
          full_name: fullName,
          relationship_hh: record.relationship_hh || '',
          birthday: normalizeCSVDate(record.birthday),
sex: normalizeCSVGender(record.sex),
          civil_status: record.civil_status || '',
          education_attainment:
            record.education_attainment || '',
          occupation: record.occupation || '',
          occupation_details: '',
          disability_present:
            record.disability_present || '',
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

  const invalidRows = bulkPreview.filter(
    (item) => !item.valid
  );

  if (invalidRows.length > 0) {
    toast.error('Please correct all invalid rows before importing.');
    return;
  }

  setBulkImportBusy(true);

  try {
    const importedMembers = bulkPreview.map(
      (item, index) => ({
        ...item.member,
        member_id: `temp-bulk-${Date.now()}-${index}`,
      })
    );

    if (editId) {
      // Existing household: save members through the existing API.
      for (const item of importedMembers) {
        const {
          member_id,
          ...payload
        } = item;

        const response = await api.post(
          `/households/${editId}/members`,
          payload
        );

        if (!response?.member) {
          throw new Error(
            `The server did not return the saved member: ${payload.full_name}`
          );
        }

        setMembers((previous) => [
          ...previous,
          response.member,
        ]);
      }
    } else {
      // New household: stage members until the household is saved.
      setMembers((previous) => [
        ...previous,
        ...importedMembers,
      ]);
    }

    setBulkPreview([]);
    toast.success('Bulk household-member import completed.');
  } catch (error) {
    console.error('Bulk member import failed:', error);
    toast.error(
      error?.message || 'Bulk member import failed.'
    );
  } finally {
    setBulkImportBusy(false);
  }
};


  // ============================================================
  // RENDER
  // ============================================================

  return (
    <form
      onSubmit={save}
      className="space-y-6 max-w-8xl mx-auto"
    >

      {/* ======================================================
          PAGE HEADER
      ====================================================== */}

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


      {/* ======================================================
          MAIN CONTAINER
      ====================================================== */}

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
              />
            </Row>

            <Row label="Given Name">
              <input
                className={textCls}
                value={form.given_name}
                onChange={set('given_name')}
                required
              />
            </Row>

            <Row label="Middle Name">
              <input
                className={textCls}
                value={form.middle_name}
                onChange={set('middle_name')}
              />
            </Row>

            <Row label="Birth Place">
              <input
                className={textCls}
                value={form.birth_place}
                onChange={set('birth_place')}
              />
            </Row>

            <Row label="Blood Type">
              <Select
                value={form.blood_type}
                onChange={set('blood_type')}
              >
                <option value="">Select Blood Type</option>
                {['A', 'A+', 'A-', 'B', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'O', 'Unknown'].map(
                  (value) => (
                    <option key={value} value={value}>{value}</option>
                  )
                )}
              </Select>
            </Row>


            <Row label="Family Position">
              <input
                className={textCls}
                value={form.family_position}
                onChange={set('family_position')}
              />
            </Row>


            <Row label="Address">
              <input
                className={textCls}
                value={form.address}
                onChange={set('address')}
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
              />
            </Row>


            <Row label="Purok">
              <Select
                value={form.purok}
                onChange={set('purok')}
                required
              >

                <option value="">
                  Select Purok
                </option>

                {PUROKS.map(
                  ([value, label]) => (
                    <option
                      key={value}
                      value={value}
                    >
                      {label}
                    </option>
                  )
                )}

              </Select>
            </Row>

           


            <Row label="Length Residency (years)">
              <input
                className={textCls}
                type="number"
                min="0"
                value={form.length_residency}
                onChange={set('length_residency')}
              />
            </Row>

<Row label="Residence">
  <div className="flex flex-col gap-2 text-xl text-gray-800">
    {[
      { label: 'House Owner', value: 'Owner', field: 'house_owner' },
      { label: 'Renter', value: 'Renter', field: 'renter' },
      { label: 'Sharer', value: 'Sharer', field: 'sharer' },
      { label: 'Caretaker', value: 'Caretaker', field: 'caretaker' },
    ].map((option) => (
      <label
        key={option.value}
        className="flex items-center gap-4 cursor-pointer"
      >
        <input
          type="radio"
          name="residence"
          value={option.value}
          checked={form.residence === option.value}
          onChange={() =>
            setForm((previous) => ({
              ...previous,
              residence: option.value,
              house_owner: option.value === 'Owner',
              renter: option.value === 'Renter',
              sharer: option.value === 'Sharer',
              caretaker: option.value === 'Caretaker',
            }))
          }
          required
        />

        <span>{option.label}</span>
      </label>
    ))}
  </div>
</Row>

<Row label="Gender">
  <div className="flex flex-col gap-2 text-xl text-gray-800">
    {[
      { label: 'Female', value: 'female' },
      { label: 'Male', value: 'male' },
      { label: 'Not Specified', value: 'not specified' },
    ].map((option) => (
      <label
        key={option.value}
        className="flex items-center gap-4 cursor-pointer"
      >
        <input
          type="radio"
          name="sex"
          value={option.value}
          checked={form.sex === option.value}
          onChange={set('sex')}
          className="accent-brand"
          required
        />

        <span>{option.label}</span>
      </label>
    ))}
  </div>
</Row>

<Row label="Household Status">
  <div className="flex flex-col gap-2 text-xl text-gray-800">
    {[
      { label: 'Active', value: 'Active' },
      { label: 'Inactive', value: 'Inactive' },
    ].map((option) => (
      <label
        key={option.value}
        className="flex items-center gap-4 cursor-pointer"
      >
        <input
          type="radio"
          name="household_status"
          value={option.value}
          checked={form.household_status === option.value}
          onChange={set('household_status')}
          className="accent-brand"
          required
        />

        <span>{option.label}</span>
      </label>
    ))}
  </div>
</Row>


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

                <option value="Single">
                  Single
                </option>

                <option value="Married">
                  Married
                </option>

                <option value="Widowed">
                  Widowed
                </option>

                <option value="Separated">
                  Separated
                </option>

                <option value="Live-in">
                  Live-in
                </option>

                <option value="">Not specified</option>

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
      onChange={(event) =>
        setForm((prev) => ({
          ...prev,
          disability_details: event.target.value,
        }))
      }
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

                <option value="">
                  Select Education
                </option>

                <option value="None">
                  None
                </option>

                <option value="Elementary Level">
                  Elementary Level
                </option>
                
                <option value="Elementary Graduate">
                  Elementary Graduate
                </option>

                <option value="Junior High Level">
                  Junior High Level 
                </option>

                <option value="Junior High Graduate">
                  Junior High Graduate
                </option>

                <option value="Senior High School Level">
                  Senior High School Level
                </option>

                <option value="Senior High Graduate">
                  Senior High Graduate
                </option>

                <option value="ALS">
                  Alternative Learning System
                </option>

                <option value="Vocational">
                  Vocational
                </option>

                <option value="College Level">
                  College Level
                </option>

                <option value="College Graduate">
                  College Graduate
                </option>

                <option value="Master's Degree">
                  Master's Degree
                </option>

                <option value="Doctoral Degree">
                  Doctoral Degree
                </option>

              </Select>

            </Row>


            <Row label="Contact Number">

              <input
                className={textCls}
                value={form.contact_number}
                onChange={set('contact_number')}
              />

            </Row>


            {/* ==================================================
                OCCUPATION
            ================================================== */}

            <Row label="Occupation">

              <Select
                value={form.occupation}
                onChange={handleOccupationChange}
                required
              >

                <option value="">
                  Select Occupation
                </option>

                <option value="Unemployed">
                  Unemployed
                </option>

                <option value="Self-employed">
                  Self-employed
                </option>

                <option value="Government">
                  Government Employee
                </option>

                <option value="Private">
                  Private Employee
                </option>

              </Select>

            </Row>


            {/* ==================================================
                OCCUPATION DETAILS
            ================================================== */}

            {OCCUPATIONS_WITH_DETAILS.includes(
              form.occupation
            ) && (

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
                  value={
                    occupationDetails[
                      form.occupation
                    ] || ''
                  }
                  onChange={
                    handleOccupationDetailsChange
                  }
                />

              </Row>

            )}


            <Row label="Religion">

              <input
                className={textCls}
                value={form.religion}
                onChange={set('religion')}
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

  {/* UPLOAD INPUT */}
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

  {/* EXISTING UPLOADED IMAGES */}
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

  {/* NEWLY SELECTED IMAGES */}
  {/* New Images to Upload */}
{incomeProofFiles.length > 0 && (
  <div className="mt-4">
    <h4 className="mb-2 font-semibold">
      New Images to Upload
    </h4>

    <p className="text-sm text-gray-500 mb-3">
      Click an image to enlarge it. You can also remove selected images.
    </p>

    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
      {incomeProofFiles.map((file, index) => {
        const imageUrl = URL.createObjectURL(file);

        return (
          <div
            key={`${file.name}-${index}`}
            className="relative border rounded-lg p-2 bg-white shadow-sm"
          >
            {/* Remove button */}
            <button
              type="button"
              onClick={() => {
                setIncomeProofFiles((prev) =>
                  prev.filter((_, i) => i !== index)
                );
              }}
              className="absolute top-2 right-2 z-10 bg-red-600 hover:bg-red-700 text-white rounded-full w-7 h-7 flex items-center justify-center shadow"
              title="Remove image"
            >
              ×
            </button>

            {/* Image preview - click to enlarge */}
            <button
              type="button"
              onClick={() => setPreviewImage(imageUrl)}
              className="block w-full cursor-zoom-in"
              title="Click to enlarge"
            >
              <img
                src={imageUrl}
                alt={`Income proof ${index + 1}`}
                className="w-full h-32 object-cover rounded-md"
              />
            </button>

            <p className="text-xs text-gray-600 mt-2 break-words">
              {file.name}
            </p>
          </div>
        );
      })}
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


<div className="mb-5 rounded-lg border border-gray-200 bg-gray-50 p-4">
  <h4 className="font-semibold text-lg text-gray-800">
    Bulk Register Household Members
  </h4>

  <p className="text-lg text-gray-600 mt-1 mb-3">
    Import multiple household members using a CSV file.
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
              <th className="p-2 text-left">Status</th>              
              <th className="p-2 text-left">Error</th>
            </tr>
          </thead>

          <tbody>
            {bulkPreview.map((item) => (
              <tr
                key={item.rowNumber}
                className="border-t"
              >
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
          {bulkImportBusy
            ? 'Importing…'
            : 'Confirm Import'}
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


  <div className="grid md:grid-cols-3 gap-3 mb-3">
    <Input
      label="Full Name"
      value={member.full_name || ''}
      onChange={setM('full_name')}
    />

    <Input
      label="Relationship"
      value={member.relationship_hh || ''}
      onChange={setM('relationship_hh')}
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
/>
    

    {/* Sex */}
    <div>
      <label className="block text-xl text-gray-700 font-bold mb-1">
        Gender
      </label>
      <select
        className="w-full border border-gray-300 rounded-md px-3 py-2 text-xl"
        value={member.sex || ''}
        onChange={setM('sex')}
      >
        <option value="">Select gender</option>
        <option value="male">Male</option>
        <option value="female">Female</option>
      </select>
    </div>

    {/* Civil Status */}
    <div>
      <label className="block text-xl text-gray-700 font-bold mb-1">
        Civil Status
      </label>
      <select
        className="w-full border border-gray-300 rounded-md px-3 py-2 text-xl"
        value={member.civil_status || ''}
        onChange={setM('civil_status')}
      >
        <option value="">Select civil status</option>
        <option value="Single">Single</option>
        <option value="Married">Married</option>
        <option value="Widowed">Widowed</option>
        <option value="Separated">Separated</option>
        <option value="Divorced">Divorced</option>
        <option value="Live-in">Live-in</option>
      </select>
    </div>

    {/* Educational Attainment */}
    <div>
      <label className="block text-xl text-gray-700 font-bold mb-1">
        Educational Attainment
      </label>
      <select
        className="w-full border border-gray-300 rounded-md px-3 py-2 text-xl"
        value={member.education_attainment || ''}
        onChange={setM('education_attainment')}
      >
                <option value="">
                  Select Education
                </option>

                <option value="None">
                  None
                </option>

                <option value="Elementary Level">
                  Elementary Level
                </option>

                <option value="Elementary Graduate">
                  Elementary Graduate
                </option>

                <option value="Junior High Level">
                  Junior High Level 
                </option>

                <option value="Junior High Graduate">
                  Junior High Graduate
                </option>

                <option value="Senior High School Level">
                  Senior High School Level
                </option>

                <option value="Senior High School Graduate">
                  Senior High School Graduate
                </option>

                <option value="ALS">
                  Alternative Learning System
                </option>

                <option value="Vocational">
                  Vocational
                </option>

                <option value="College Level">
                  College Level
                </option>

                <option value="College Graduate">
                  College Graduate
                </option>

                <option value="Master's Degree">
                  Master's Degree
                </option>

                <option value="Doctoral Degree">
                  Doctoral Degree
                </option>
      </select>
    </div>

    {/* Occupation */}
    <Input
      label="Occupation"
      value={member.occupation || ''}
      onChange={setM('occupation')}
    />

    <Input
  label="Monthly Income (₱)"
  type="number"
  min="0"
  step="0.01"
  value={member.monthly_income ?? ''}
  onChange={setM('monthly_income')}
/>

    {/* Disability */}
    <div>
      <label className="block text-xl text-gray-700 font-bold mb-1">
        Disability
      </label>
      <select
        className="w-full border border-gray-300 rounded-md px-3 py-2 text-xl"
        value={member.disability_present || ''}
        onChange={setM('disability_present')}
      >
        <option value="">Not specified</option>
        <option value="No">No</option>
        <option value="Yes">Yes</option>
      </select>
    </div>

    {/* Add Member Button */}
    <div className="flex items-end gap-2">
      <Button
  type="button"
  variant="outline"
  onClick={addMember}
  disabled={memberBusy}
>
  {memberBusy
    ? 'Saving…'
    : editingMemberId || editingTemporaryMemberId
      ? 'Save Member Changes'
      : '+ Add Member'}
</Button>

{(editingMemberId || editingTemporaryMemberId) && (
  <Button
    type="button"
    variant="outline"
    onClick={() => {
      setMember({ ...EMPTY_MEMBER });
      setEditingMemberId(null);
      setEditingTemporaryMemberId(null);
    }}
  >
    Cancel Edit
  </Button>
)}
    </div>
  </div>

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
        Relationship: {m.relationship_hh || '—'} ·
        Age: {calculateAge(m.birthday) || '—'} ·
        Sex: {m.sex || '—'} ·
        Civil Status: {m.civil_status || '—'}
      </div>

      <div className="text-sm text-gray-600">
        Education: {m.education_attainment || '—'} ·
        Occupation: {m.occupation || '—'} ·
        Disability: {m.disability_present || 'Not specified'}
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
            BUTTONS
        ==================================================== */}

        <div className="flex justify-end mt-6">

  <Button
    type="submit"
    disabled={busy}
  >
    {busy
      ? 'Saving…'
      : editId
        ? 'Save Changes'
        : 'Save'}
  </Button>

</div>


{/* Image Enlargement Modal */}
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