import { DATA_TREATMENT_DOC } from '@/legal/legal-docs';
import { DeleteSubmissionForm } from '@/components/feedback/DeleteSubmissionForm';
import LegalDocPage from './LegalDocPage';

export default function DataTreatmentPage() {
  return <LegalDocPage doc={DATA_TREATMENT_DOC}><DeleteSubmissionForm /></LegalDocPage>;
}
