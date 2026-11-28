import PDFDocument from 'pdfkit';

export function buildAssessmentPDFStream({
  assessment,
  patientUser,
  patientProfile,
  aiSummary,
  riskFlags,
  ocrResults,
  followUp,
  doctorReviews,
}) {
  const doc = new PDFDocument({ margin: 45, size: 'A4' });

  // Header
  doc.fillColor('#0F4C81').fontSize(20).text('HealthTriage AI — Clinical Triage Report');
  doc.fillColor('#475569').fontSize(10).text(`Reference Number: ${assessment.referenceNumber}`);
  doc.text(`Submitted: ${new Date(assessment.submittedAt).toLocaleString()}`);
  doc.text(`Status: ${assessment.status}   |   Rules Urgency: ${assessment.highestUrgency.toUpperCase()}`);
  doc.moveDown(0.5);

  // Embed QR Code if available
  if (assessment.qrCodeDataUrl && assessment.qrCodeDataUrl.startsWith('data:image/png;base64,')) {
    const base64Data = assessment.qrCodeDataUrl.replace(/^data:image\/png;base64,/, '');
    const imgBuf = Buffer.from(base64Data, 'base64');
    try {
      doc.image(imgBuf, 455, 42, { width: 90 });
    } catch {
      // ignore if image buffer malformed
    }
  }

  doc.moveTo(45, 130).lineTo(550, 130).strokeColor('#CBD5E1').stroke();
  doc.moveDown(1.5);

  const sectionTitle = (title) => {
    doc.moveDown(0.6);
    doc.fillColor('#0F4C81').fontSize(12).text(title, { underline: true });
    doc.moveDown(0.2);
    doc.fillColor('#1E293B').fontSize(10);
  };

  sectionTitle('1. Patient Information');
  doc.text(`Name: ${patientUser?.name || 'N/A'}`);
  doc.text(`Age: ${patientProfile?.age ?? 'Not provided'}   |   Gender: ${patientProfile?.gender || 'Not provided'}`);
  doc.text(`Preferred Language: ${assessment.preferredLanguage || 'en'}`);

  sectionTitle('2. Symptom Summary (Patient-Reported)');
  doc.text(`Main Complaint: ${aiSummary?.mainComplaint || assessment.mainComplaint || 'N/A'}`);
  doc.text(`Reported Symptoms: ${assessment.symptomsText || assessment.voiceTranscript || 'N/A'}`);
  if (assessment.translatedSymptomsEn && assessment.translatedSymptomsEn !== assessment.symptomsText) {
    doc.text(`English Translation: ${assessment.translatedSymptomsEn}`);
  }
  doc.text(`Duration: ${aiSummary?.duration || 'Not specified'}`);

  sectionTitle('3. Medical Report & OCR Summary');
  if (ocrResults && ocrResults.length > 0) {
    ocrResults.forEach((ocr, idx) => {
      doc.text(`Document ${idx + 1}: ${ocr.verifiedText || ocr.rawText || 'No text extracted'}`);
      if (ocr.extractedValues?.length) {
        ocr.extractedValues.forEach((v) => {
          doc.text(`  • ${v.parameter}: ${v.value} ${v.unit || ''}`);
        });
      }
      if (ocr.uncertaintyNotes) {
        doc.fillColor('#B45309').text(`  Uncertainty: ${ocr.uncertaintyNotes}`).fillColor('#1E293B');
      }
    });
  } else {
    doc.text('No medical reports uploaded.');
  }

  sectionTitle('4. Follow-Up Questions & Answers');
  if (followUp?.questions?.length) {
    followUp.questions.forEach((q, idx) => {
      const ans = q.skipped ? 'Skipped' : q.answer || 'Not answered';
      doc.text(`${idx + 1}. ${q.questionText}`);
      doc.text(`   Answer: ${ans}`);
    });
  } else {
    doc.text('No follow-up questions recorded.');
  }

  sectionTitle('5. AI-Generated Triage Summary (Advisory Only)');
  doc.text(aiSummary?.clinicalStaffSummary || 'Summary pending.');
  if (aiSummary?.doctorEditedSummary) {
    doc.moveDown(0.3);
    doc.fillColor('#0F766E').text(`Doctor-Edited Summary: ${aiSummary.doctorEditedSummary}`).fillColor('#1E293B');
  }

  sectionTitle('6. Rules-Based Risk Flags');
  if (riskFlags && riskFlags.length > 0) {
    riskFlags.forEach((f) => {
      doc.text(`• [${f.urgencyCategory.toUpperCase()}] ${f.title} — ${f.reason} (Doctor status: ${f.doctorDecision})`);
    });
  } else {
    doc.text('No automated risk flags triggered.');
  }

  if (doctorReviews && doctorReviews.length > 0) {
    sectionTitle('7. Doctor Review Notes');
    doctorReviews.forEach((r) => {
      doc.text(`• [${new Date(r.createdAt).toLocaleString()}] Action: ${r.action} — ${r.notes || 'No notes'}`);
    });
  }

  doc.moveDown(1.2);
  doc
    .fillColor('#64748B')
    .fontSize(8.5)
    .text(
      'DISCLAIMER: This platform is an educational prototype for healthcare triage support. It does not diagnose diseases or prescribe treatments. All information must be reviewed by qualified medical professionals.',
      { align: 'center' }
    );

  doc.end();
  return doc;
}
