/**
 * BioShield Multilingual Support (English, Hindi, Kannada)
 * + Mobile menu toggle + Active link highlighting
 */
(function () {
  const TRANSLATIONS = {
    en: {
      brandName: 'BioShield Farm Watch',
      navHome: 'Home',
      navRegister: 'Register Farm',
      navLogin: 'Farmer Login',
      navDashboard: 'Live Monitor',
      navAdmin: 'Admin Portal',
      heroTitle: '24/7 Farm & Plantation Intrusion Alert System',
      heroDesc: 'Protect your crops, coffee estates, and farmland across India. Mark your land on the live satellite map, verify ownership papers with an admin, and receive distinct buzzer sounds and alerts whenever an animal or human enters.',
      btnRegister: 'Register Your Farm',
      btnLogin: 'Farmer Login',
      btnAdmin: 'Admin Verification',
      step1Title: '1. Select Your Farm on Satellite Map',
      step1Desc: 'Draw a square or boundary around your farm or plantation anywhere in India. If your land is in thick forest cover, the system warns you immediately.',
      step2Title: '2. Upload Land Ownership Papers',
      step2Desc: 'Upload your RTC, Pahani, Patta, or 7/12 document. An admin checks that your papers match your marked map area before activating alerts.',
      step3Title: '3. Distinct Buzzer & Live Alerts',
      step3Desc: 'Hear one buzzer sound for wild animals and a different siren for human entry. View photos, entry zones, and activity insights 24/7.',
      footerPrivacy: 'Privacy Policy',
      footerTerms: 'Terms & Conditions',
      footerRefund: 'Refund Policy',
      footerDataReq: 'Delete or Export My Data'
    },
    hi: {
      brandName: 'बायोशील्ड फार्म वॉच',
      navHome: 'होम',
      navRegister: 'खेत पंजीकरण',
      navLogin: 'किसान लॉगिन',
      navDashboard: 'लाइव मॉनिटर',
      navAdmin: 'एडमिन पोर्टल',
      heroTitle: '24/7 खेत और बागान सुरक्षा अलर्ट सिस्टम',
      heroDesc: 'पूरे भारत में अपनी फसलों, कॉफी बागानों और खेतों की रक्षा करें। लाइव सैटेलाइट मानचित्र पर अपनी जमीन चुनें, जमीन के कागजात सत्यापित कराएं और जानवर या व्यक्ति के प्रवेश पर अलग-अलग बजर साउंड और अलर्ट पाएं।',
      btnRegister: 'अपना खेत पंजीकृत करें',
      btnLogin: 'किसान लॉगिन',
      btnAdmin: 'एडमिन सत्यापन',
      step1Title: '1. सैटेलाइट मैप पर खेत चुनें',
      step1Desc: 'भारत में कहीं भी अपने खेत के चारों ओर चौकोर या सीमा बनाएं। घने जंगल वाले क्षेत्र में सिस्टम तुरंत चेतावनी देता है।',
      step2Title: '2. जमीन के कागजात अपलोड करें',
      step2Desc: 'अपना खतौनी, पट्टा या 7/12 दस्तावेज अपलोड करें। एडमिन जांच के बाद ही अलर्ट शुरू होते हैं।',
      step3Title: '3. अलग बजर और लाइव अलर्ट',
      step3Desc: 'जंगली जानवर के लिए अलग बजर और इंसान के प्रवेश के लिए अलग सायरन सुनें। फोटो और अलर्ट जोन 24/7 देखें।',
      footerPrivacy: 'गोपनीयता नीति',
      footerTerms: 'नियम और शर्तें',
      footerRefund: 'रिफंड नीति',
      footerDataReq: 'डेटा हटाएं या डाउनलोड करें'
    },
    kn: {
      brandName: 'ಬಯೋಶೀಲ್ಡ್ ಫಾರ್ಮ್ ವಾಚ್',
      navHome: 'ಮುಖಪುಟ',
      navRegister: 'ಜಮೀನು ನೋಂದಣಿ',
      navLogin: 'ರೈತ ಲಾಗಿನ್',
      navDashboard: 'ಲೈವ್ ಮಾನಿಟರ್',
      navAdmin: 'ಅಡ್ಮಿನ್ ಪೋರ್ಟಲ್',
      heroTitle: '24/7 ಕೃಷಿ ಮತ್ತು ತೋಟದ ರಕ್ಷಣಾ ಎಚ್ಚರಿಕೆ ವ್ಯವಸ್ಥೆ',
      heroDesc: 'ಭಾರತದಾದ್ಯಂತ ನಿಮ್ಮ ಬೆಳೆ, ಕಾಫಿ ತೋಟ ಮತ್ತು ಕೃಷಿ ಭೂಮಿಯನ್ನು ರಕ್ಷಿಸಿ. ಲೈವ್ ಸ್ಯಾಟಲೈಟ್ ನಕ್ಷೆಯಲ್ಲಿ ನಿಮ್ಮ ಜಮೀನನ್ನು ಗುರುತಿಸಿ, ಜಮೀನು ದಾಖಲೆಗಳನ್ನು ಅಡ್ಮಿನ್ ಮೂಲಕ ದೃಢೀಕರಿಸಿ, ಪ್ರಾಣಿ ಅಥವಾ ಮನುಷ್ಯರು ಪ್ರವೇಶಿಸಿದಾಗ ಪ್ರತ್ಯೇಕ ಬಜರ್ ಶಬ್ದ ಮತ್ತು ಎಚ್ಚರಿಕೆ ಪಡೆಯಿರಿ.',
      btnRegister: 'ಜಮೀನು ನೋಂದಾಯಿಸಿ',
      btnLogin: 'ರೈತ ಲಾಗಿನ್',
      btnAdmin: 'ಅಡ್ಮಿನ್ ಪರಿಶೀಲನೆ',
      step1Title: '1. ಸ್ಯಾಟಲೈಟ್ ನಕ್ಷೆಯಲ್ಲಿ ಜಮೀನು ಆಯ್ಕೆ',
      step1Desc: 'ಭಾರತದ ಎಲ್ಲಿಯಾದರೂ ನಿಮ್ಮ ಜಮೀನಿನ ಸುತ್ತ ಚೌಕ ಅಥವಾ ಗಡಿ ಗುರುತಿಸಿ. ದಟ್ಟ ಅರಣ್ಯ ಪ್ರದೇಶವಾಗಿದ್ದರೆ ತಕ್ಷಣ ಎಚ್ಚರಿಕೆ ತೋರಿಸುತ್ತದೆ.',
      step2Title: '2. ಜಮೀನಿನ ದಾಖಲೆ ಅಪ್ಲೋಡ್ ಮಾಡಿ',
      step2Desc: 'ನಿಮ್ಮ RTC, ಪಹಣಿ ಅಥವಾ ಪಟ್ಟಾ ದಾಖಲೆಯನ್ನು ಅಪ್ಲೋಡ್ ಮಾಡಿ. ಅಡ್ಮಿನ್ ಪರಿಶೀಲಿಸಿದ ನಂತರವೇ ಎಚ್ಚರಿಕೆ ಸಕ್ರಿಯವಾಗುತ್ತದೆ.',
      step3Title: '3. ಪ್ರತ್ಯೇಕ ಬಜರ್ ಮತ್ತು ಲೈವ್ ಎಚ್ಚರಿಕೆ',
      step3Desc: 'ಪ್ರಾಣಿ ಪ್ರವೇಶಕ್ಕೆ ಒಂದು ಬಜರ್ ಶಬ್ದ ಮತ್ತು ಮನುಷ್ಯರ ಪ್ರವೇಶಕ್ಕೆ ಬೇರೆ ಸೈರನ್ ಶಬ್ದ ಕೇಳಿ. ಫೋಟೋ ಮತ್ತು ಎಚ್ಚರಿಕೆ ವಲಯಗಳನ್ನು 24/7 ನೋಡಿ.',
      footerPrivacy: 'ಗೌಪ್ಯತಾ ನೀತಿ',
      footerTerms: 'ನಿಯಮಗಳು ಮತ್ತು ಷರತ್ತುಗಳು',
      footerRefund: 'ಮರುಪಾವತಿ ನೀತಿ',
      footerDataReq: 'ಡೇಟಾ ಅಳಿಸಿ ಅಥವಾ ಪಡೆಯಿರಿ'
    }
  };

  function applyLanguage(lang) {
    const dict = TRANSLATIONS[lang] || TRANSLATIONS.en;
    localStorage.setItem('bs_lang', lang);
    document.documentElement.lang = lang;

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (dict[key]) {
        el.textContent = dict[key];
      }
    });

    const select = document.getElementById('langSelect');
    if (select && select.value !== lang) {
      select.value = lang;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const saved = localStorage.getItem('bs_lang') || 'en';
    applyLanguage(saved);

    const select = document.getElementById('langSelect');
    if (select) {
      select.addEventListener('change', (e) => {
        applyLanguage(e.target.value);
      });
    }

    const menuBtn = document.getElementById('mobileMenuBtn');
    const navLinks = document.getElementById('navLinks');
    if (menuBtn && navLinks) {
      menuBtn.addEventListener('click', () => {
        navLinks.classList.toggle('open');
      });
    }

    // Highlight active nav link
    const path = window.location.pathname;
    document.querySelectorAll('#navLinks a').forEach((a) => {
      if (a.getAttribute('href') === path) {
        a.classList.add('active');
      }
    });
  });

  window.BioShieldI18n = { applyLanguage, TRANSLATIONS };
})();
