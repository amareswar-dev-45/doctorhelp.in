import { createContext, useContext, useState } from 'react';

const TRANSLATIONS = {
  en: {
    appTitle: 'HealthTriage',
    welcome: 'Welcome',
    subtitle: 'Your health, our priority',
    newAssessment: 'New Patient Assessment',
    howDescribe: 'How would you like to describe your health problem?',
    describeSymptoms: 'Describe Your Symptoms',
    speakSymptoms: 'Speak Your Symptoms',
    uploadReport: 'Upload Medical Report',
    captureImage: 'Capture Image',
    prevReportsHeading: 'Do you have any previous medical reports?',
    skipForNow: 'Skip for now',
    additionalQuestions: 'Additional Questions',
    generateReport: 'Generate My Report',
    successTitle: 'Your health assessment has been generated successfully.',
    backToDashboard: 'Back to Dashboard',
    downloadPdf: 'Download PDF',
    disclaimer:
      'This platform is an educational prototype for healthcare triage support. It does not diagnose diseases or prescribe treatments. All information must be reviewed by qualified medical professionals.',
  },
  hi: {
    appTitle: 'HealthTriage',
    welcome: 'स्वागत है',
    subtitle: 'आपका स्वास्थ्य, हमारी प्राथमिकता',
    newAssessment: 'नया रोगी मूल्यांकन',
    howDescribe: 'आप अपनी स्वास्थ्य समस्या का वर्णन कैसे करना चाहेंगे?',
    describeSymptoms: 'अपने लक्षण लिखें',
    speakSymptoms: 'अपने लक्षण बोलें',
    uploadReport: 'मेडिकल रिपोर्ट अपलोड करें',
    captureImage: 'फोटो खींचें / अपलोड करें',
    prevReportsHeading: 'क्या आपके पास कोई पिछली मेडिकल रिपोर्ट है?',
    skipForNow: 'अभी छोड़ें',
    additionalQuestions: 'अतिरिक्त प्रश्न',
    generateReport: 'मेरी रिपोर्ट बनाएं',
    successTitle: 'आपका स्वास्थ्य मूल्यांकन सफलतापूर्वक तैयार हो गया है।',
    backToDashboard: 'डैशबोर्ड पर वापस जाएं',
    downloadPdf: 'PDF डाउनलोड करें',
    disclaimer:
      'यह प्लेटफ़ॉर्म स्वास्थ्य सेवा ट्राइएज सहायता के लिए एक शैक्षिक प्रोटोटाइप है। यह रोगों का निदान नहीं करता और न ही उपचार बताता है। सभी जानकारी की समीक्षा योग्य चिकित्सकों द्वारा की जानी चाहिए।',
  },
  or: {
    appTitle: 'HealthTriage',
    welcome: 'ସ୍ୱାଗତମ୍',
    subtitle: 'ଆପଣଙ୍କ ସ୍ୱାସ୍ଥ୍ୟ, ଆମର ପ୍ରାଥମିକତା',
    newAssessment: 'ନୂତନ ରୋଗୀ ମୂଲ୍ୟାଙ୍କନ',
    howDescribe: 'ଆପଣ ଆପଣଙ୍କ ସ୍ୱାସ୍ଥ୍ୟ ସମସ୍ୟା କିପରି ବର୍ଣ୍ଣନା କରିବାକୁ ଚାହିଁବେ?',
    describeSymptoms: 'ଆପଣଙ୍କ ଲକ୍ଷଣ ଲେଖନ୍ତୁ',
    speakSymptoms: 'ଆପଣଙ୍କ ଲକ୍ଷଣ କୁହନ୍ତୁ',
    uploadReport: 'ମେଡିକାଲ୍ ରିପୋର୍ଟ ଅପଲୋଡ୍ କରନ୍ତୁ',
    captureImage: 'ଫଟୋ ଉଠାନ୍ତୁ / ଅପଲୋଡ୍ କରନ୍ତୁ',
    prevReportsHeading: 'ଆପଣଙ୍କ ପାଖରେ କୌଣସି ପୂର୍ବ ମେଡିକାଲ୍ ରିପୋର୍ଟ ଅଛି କି?',
    skipForNow: 'ବର୍ତ୍ତମାନ ପାଇଁ ଛାଡ଼ନ୍ତୁ',
    additionalQuestions: 'ଅତିରିକ୍ତ ପ୍ରଶ୍ନ',
    generateReport: 'ମୋର ରିପୋର୍ଟ ତିଆରି କରନ୍ତୁ',
    successTitle: 'ଆପଣଙ୍କ ସ୍ୱାସ୍ଥ୍ୟ ମୂଲ୍ୟାଙ୍କନ ସଫଳତାର ସହ ତିଆରି ହୋଇଛି।',
    backToDashboard: 'ଡ୍ୟାଶବୋର୍ଡକୁ ଫେରନ୍ତୁ',
    downloadPdf: 'PDF ଡାଉନଲୋଡ୍ କରନ୍ତୁ',
    disclaimer:
      'ଏହି ପ୍ଲାଟଫର୍ମ ସ୍ୱାସ୍ଥ୍ୟସେବା ଟ୍ରାଇଜ୍ ସହାୟତା ପାଇଁ ଏକ ଶିକ୍ଷାଗତ ପ୍ରୋଟୋଟାଇପ୍। ଏହା ରୋଗ ନିରୂପଣ କରେ ନାହିଁ କିମ୍ବା ଚିକିତ୍ସା ପରାମର୍ଶ ଦିଏ ନାହିଁ। ସମସ୍ତ ତଥ୍ୟ ଯୋଗ୍ୟ ଡାକ୍ତରଙ୍କ ଦ୍ୱାରା ସମୀକ୍ଷା ହେବା ଆବଶ୍ୟକ।',
  },
};

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(() => localStorage.getItem('ht_lang') || 'en');

  const changeLang = (newLang) => {
    setLang(newLang);
    localStorage.setItem('ht_lang', newLang);
  };

  const t = (key) => TRANSLATIONS[lang]?.[key] || TRANSLATIONS.en[key] || key;

  return (
    <LanguageContext.Provider value={{ lang, changeLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
