# BUILD A COMPLETE MULTIMODAL HEALTHCARE TRIAGE PLATFORM

Act as a Senior MERN Stack Developer, AI Engineer, UI/UX Designer, System Architect and Security Engineer.

Build a complete, modern, production-quality healthcare triage web application based on the following workflow.

IMPORTANT: Follow the exact patient journey described below. Do not change the workflow or add unnecessary steps.

## 1. TECHNOLOGY STACK

Frontend:
- React.js + Vite
- JavaScript
- Tailwind CSS
- React Router
- Axios
- Context API
- Lucide React icons
- Recharts

Backend:
- Node.js
- Express.js
- REST APIs
- JWT authentication
- bcrypt
- Multer
- Zod validation

Database:
- MongoDB Atlas
- Mongoose

AI:
- Gemini API for summaries and follow-up questions.
- PaddleOCR for medical report extraction.
- OpenAI Whisper local implementation for speech-to-text.
- AI4Bharat IndicTrans2 for Indian language translation.
- Python for OCR/AI services where required.
- Python-based rules engine for safety flags.

I WILL PROVIDE:
- Gemini API Key.
- MongoDB Atlas Connection URL.

Put all credentials in environment variables. Never expose credentials in frontend code.

Use free and open-source models wherever possible. Do not use paid APIs without my permission.

## 2. FIRST SCREEN: LOGIN / SIGNUP

When someone opens the application, show a professional login page.

Provide:
- Login
- Signup
- Forgot password
- Email and password authentication
- Role selection during registration

Two main roles:

1. Patient
2. Doctor / Medical Officer

Admin can be a separate optional role.

After login, redirect users according to their role.

Patients must never access doctor-only pages.

Doctors must never access unauthorized patient records.

## 3. PATIENT DASHBOARD

After successful patient login, show a clean dashboard.

Dashboard should contain:

- Welcome message.
- Patient profile.
- Total submitted cases.
- Pending doctor reviews.
- Reviewed reports.
- Recent reports.
- Report status.

Most important UI element:

A large floating or prominent circular PLUS (+) button.

Button text: "New Patient Assessment"

When the patient clicks it, start the new assessment workflow.

The plus button should be clearly visible on desktop and mobile.

## 4. NEW PATIENT ASSESSMENT - FOUR INPUT METHODS

When the patient clicks the + button, open a clean new assessment screen.

At the top show:

"How would you like to describe your health problem?"

Below this heading, display exactly FOUR input cards in a 2x2 grid.

TOP ROW:

CARD 1 - TEXT INPUT
- Icon: Keyboard / Message.
- Title: Describe Your Symptoms.
- Allow patients to type their symptoms.
- Provide a large text area.
- Example: "I have had a fever for three days and headache since yesterday."

CARD 2 - VOICE INPUT
- Icon: Microphone.
- Title: Speak Your Symptoms.
- Allow microphone recording.
- Start and stop recording buttons.
- Use Whisper for transcription.
- Allow editing the transcribed text.
- Support Hindi, English and Odia where technically feasible.

BOTTOM ROW:

CARD 3 - MEDICAL REPORT / PDF UPLOAD
- Icon: FileText.
- Title: Upload Medical Report.
- Allow PDF, JPG and PNG.
- Extract text using OCR.
- Display extracted text for verification.

CARD 4 - CAMERA / IMAGE INPUT
- Icon: Camera.
- Title: Capture Image.
- Allow camera access.
- Allow image capture or image selection.
- Show image preview.
- Extract readable document information where appropriate.
- Do not interpret medical images as a definitive diagnosis.

IMPORTANT INPUT RULES:

- Patient can use any ONE input method.
- Patient can combine multiple input methods.
- Do not force patients to fill all four methods.
- Clearly show selected input methods.
- Provide Continue button.
- Provide Back button.
- Validate that at least one valid symptom input exists before continuing.
- Preserve all inputs when navigating backward.

The four cards must appear exactly in a 2x2 layout on desktop and a responsive layout on mobile.

## 5. OPTIONAL MEDICAL REPORT STEP

After symptom input, show a separate screen:

"Do you have any previous medical reports?"

Provide:
- Upload PDF
- Upload Image
- Skip for now

This step must be optional.

If a patient already uploaded a medical report in the previous step, do not ask them to upload it again unnecessarily.

If uploaded:
- Run OCR.
- Extract available medical report text.
- Organize detected values.
- Preserve units and original text.
- Show extracted information to the patient.
- Allow verification and correction.

If skipped:
- Continue directly to follow-up questions.

## 6. AI FOLLOW-UP QUESTION STEP

After collecting symptom information and optional reports, call Gemini API.

Gemini should analyze the provided patient information and identify missing details.

Generate relevant questions based on the information already provided.

Examples:
- How many days have you experienced these symptoms?
- Do you have a measured temperature?
- Are you experiencing difficulty breathing?
- Have you experienced this problem before?
- Are you currently taking any medication?

IMPORTANT:
- Questions must depend on actual missing information.
- Do not ask the same question repeatedly.
- Do not generate unnecessary questions.
- Do not ask every patient the same fixed questions.
- Allow patients to skip questions they cannot answer.
- Store all questions and answers.
- Keep AI-generated questions advisory.
- Do not allow the AI to diagnose diseases or prescribe medicine.

Show a progress indicator such as:

Step 3 of 4 - Additional Questions

After answering, provide a "Generate My Report" button.

## 7. FINAL AI-GENERATED TRIAGE REPORT

After the patient submits all information, generate a structured report.

Use Gemini API to organize the information.

The report should contain:

PATIENT INFORMATION:
- Patient name.
- Patient reference number.
- Age, if provided.
- Gender, if provided.
- Submission date and time.
- Preferred language.

SYMPTOM SUMMARY:
- Main complaint.
- Symptoms.
- Duration.
- Timeline.
- Patient-reported details.

MEDICAL REPORT SUMMARY:
- Extracted report values.
- Units.
- Source document.
- OCR uncertainty, if applicable.

FOLLOW-UP INFORMATION:
- Questions asked.
- Patient answers.
- Missing or unavailable information.

AI SUMMARY:
- Short, clear summary for medical staff.
- Distinguish patient-reported information from OCR-extracted values.
- Highlight uncertainty.

RISK FLAGS:
- Predefined rules-based warning signals.
- Reason for each flag.
- Appropriate urgency category.
- Clinical review required.

Never present this as a diagnosis or treatment recommendation.

## 8. UNIQUE REFERENCE NUMBER AND QR CODE

This is a VERY IMPORTANT feature.

Every successfully submitted assessment must generate:

1. A unique reference number.
2. A QR code linked to the assessment.

Example reference format:

HT-2026-000001

Reference number must be generated securely by the backend and must be unique.

QR CODE REQUIREMENTS:

- Generate QR code after successful report creation.
- QR code must contain a secure assessment lookup URL or opaque random token.
- Never encode complete medical information directly inside the QR code.
- Require authorized doctor authentication before showing protected medical details.
- Prevent unauthorized access through guessing reference numbers.
- QR code should open the doctor-side assessment lookup page after authentication.
- Include reference number and QR code in the final report.

FINAL PATIENT SCREEN:

Show a success screen:

"Your health assessment has been generated successfully."

Display:
- QR code.
- Reference number.
- Submission date.
- Current review status.
- Download PDF button.
- Back to dashboard button.

The patient must be able to open their submitted report later.

## 9. DOCTOR DASHBOARD

Create a separate professional doctor dashboard.

Sidebar navigation:

- Overview
- Patient Queue
- Pending Reviews
- Reviewed Cases
- Emergency Flags
- Referrals
- Profile

Dashboard statistics:

- Total cases.
- Pending cases.
- Reviewed cases.
- Cases with emergency warning flags.
- Referrals.

PATIENT QUEUE:

Display a table with:

- Reference Number.
- Patient Name.
- Age.
- Main Complaint.
- Submission Time.
- Rules-Based Urgency Flag.
- Review Status.
- View Details Action.

Provide:
- Search by reference number.
- Search by patient name.
- Filter by status.
- Filter by urgency flag.
- Sorting and pagination.

Do not use AI-generated urgency as an automatically confirmed clinical decision.

## 10. DOCTOR REPORT ACCESS THROUGH QR OR REFERENCE NUMBER

Doctor should be able to access a patient assessment in two ways:

METHOD 1 - QR SCANNER

- Add a Scan QR button in the doctor dashboard.
- Use browser camera access.
- Scan the QR code.
- Extract the secure assessment lookup token.
- Retrieve the corresponding report after authorization.

METHOD 2 - REFERENCE NUMBER

- Add a search field.
- Doctor enters the reference number.
- Search the database.
- Display the corresponding assessment if the doctor has permission.

Never allow public access to private patient reports.

## 11. DOCTOR REVIEW SCREEN

When a doctor opens an assessment, show:

- Patient information.
- Original symptoms.
- Voice transcription.
- Translated symptoms.
- Uploaded medical reports.
- OCR-extracted values.
- Symptom timeline.
- AI-generated summary.
- Follow-up questions and answers.
- Missing information.
- Rules-based risk flags.

DOCTOR ACTIONS:

- Verify information.
- Edit or correct the summary.
- Add medical notes.
- Confirm or dismiss a warning flag with reason.
- Request additional information.
- Mark as reviewed.
- Escalate for urgent professional review.
- Prepare referral summary.

After review, update patient dashboard status.

Possible statuses:

- Submitted
- Pending Review
- Under Review
- Additional Information Requested
- Reviewed
- Referred

Record reviewer ID, action, date and time.

Only authorized medical staff can approve a review.

## 12. AI AND OPEN-SOURCE INTEGRATION

Use the following technologies:

- Gemini API: summary and follow-up questions.
- PaddleOCR: medical report OCR.
- Whisper: speech transcription.
- IndicTrans2: Hindi, English and Odia translation.
- Python Rules Engine: predefined urgency flags.

Download and configure open-source model weights and dependencies automatically where possible.

Before downloading large models, inspect system RAM, available disk space and hardware compatibility.

Use modular Python services connected to Express through secure internal HTTP APIs.

If a service cannot run locally, explain the issue and suggest a free alternative.

Never silently substitute paid services.

## 13. DATABASE COLLECTIONS

Design MongoDB collections:

- Users
- Patients
- Assessments
- MedicalReports
- OCRResults
- FollowUpQuestions
- AISummaries
- RiskFlags
- DoctorReviews
- Referrals
- ConsentRecords
- AuditLogs

Create proper schema validation, indexes, timestamps and references.

Use secure backend-generated reference numbers.

## 14. SECURITY AND PRIVACY

- JWT authentication.
- Password hashing.
- Role-based authorization.
- Patient consent.
- Protected medical report endpoints.
- Private file storage.
- Secure QR access.
- Rate limiting.
- Input validation.
- File upload restrictions.
- Audit logs.
- Minimal data retention.
- Secure environment variables.

Use only synthetic patient records during development and demonstration.

Display a disclaimer:

"This platform is an educational prototype for healthcare triage support. It does not diagnose diseases or prescribe treatments. All information must be reviewed by qualified medical professionals."

## 15. UI/UX REQUIREMENTS

Design a premium, professional healthcare SaaS application.

Style:
- White background.
- Blue and teal healthcare palette.
- Clean cards.
- Rounded corners.
- Subtle shadows.
- Modern typography.
- Lucide icons.
- Responsive layouts.

Patient interface:
- Simple.
- Easy for low digital literacy.
- Minimal steps.
- Large buttons.
- Clear progress indicators.
- Easy language switching.

Doctor interface:
- Professional.
- Data-focused.
- Clear patient queues.
- Readable medical reports.
- Strong separation between AI-generated content and doctor-approved notes.

Avoid generic dashboards and unnecessary animations.

## 16. DEVELOPMENT RULES

- Inspect the existing project before changing anything.
- Preserve working features.
- Build functional features, not just visual mockups.
- No fake buttons.
- No hardcoded patient records in production code.
- No fake AI responses.
- Use synthetic data only for testing.
- Test every API.
- Handle failures gracefully.
- Keep frontend, backend and AI services modular.
- Document setup and deployment.
- Do not claim production readiness without appropriate testing.

Build in phases:

Phase 1: Authentication and role-based dashboards.

Phase 2: Patient dashboard and + New Assessment workflow.

Phase 3: Four input methods.

Phase 4: Optional report upload and OCR.

Phase 5: AI follow-up questions and multilingual processing.

Phase 6: Final report, reference number and QR code.

Phase 7: Doctor dashboard, QR scanning and reference lookup.

Phase 8: Doctor review, audit logs, security and testing.

Start by inspecting my existing codebase. Show me the architecture and then implement Phase 1 and Phase 2. Continue phase by phase, testing each feature before moving forward.

The exact patient workflow described above must be preserved.