import type { Metadata } from 'next';
import { NOTICE_LANGUAGES } from '../notice-translations';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'गोपनीयता सूचना (हिंदी)',
  description: 'Udyaibase आपका कौन-सा व्यक्तिगत डेटा लेता है, क्यों लेता है, और आप अपने अधिकारों का उपयोग कैसे कर सकते हैं।',
  alternates: { canonical: 'https://udyaibase.com/privacy/hi', languages: { en: 'https://udyaibase.com/privacy', hi: 'https://udyaibase.com/privacy/hi' } },
};

/**
 * The privacy notice in Hindi (DPDP Act, section 5(3): a person may read the notice in an Indian language).
 * A plain summary of the English policy; the English text is the full version and decides any difference.
 */
export default function PrivacyNoticeHindiPage() {
  return (
    <div lang="hi" className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <h1 className="font-sora font-bold text-xl sm:text-2xl text-navy dark:text-white mb-2">गोपनीयता सूचना</h1>
      <p className="text-sm text-gray-500 mb-8">
        अंतिम अपडेट: 10 दिसंबर 2026 · <Link href="/privacy" lang="en" className="text-brand hover:underline">Read in English</Link>
        {NOTICE_LANGUAGES.filter((l) => l.code !== 'hi').map((l) => (
          <span key={l.code}> · <Link href={`/privacy/${l.code}`} lang={l.code} className="text-brand hover:underline">{l.name}</Link></span>
        ))}
      </p>

      <div className="prose prose-sm dark:prose-invert max-w-none prose-headings:font-sora prose-headings:text-navy dark:prose-headings:text-white prose-a:text-brand">
        <p>
          यह सूचना डिजिटल व्यक्तिगत डेटा संरक्षण अधिनियम, 2023 (DPDP Act) के अनुसार दी जा रही है। यह हमारी
          अंग्रेज़ी <Link href="/privacy" lang="en">Privacy Policy</Link> का सरल सार है। किसी भी अंतर की स्थिति में अंग्रेज़ी संस्करण मान्य होगा।
        </p>

        <h2>1. हम कौन हैं</h2>
        <p>Udyaibase Technologies Pvt Ltd, विजयवाड़ा, आंध्र प्रदेश, भारत। आपके डेटा के लिए हम ही ज़िम्मेदार (Data Fiduciary) हैं।</p>

        <h2>2. यह सेवा किसके लिए है</h2>
        <p>
          हमारी सेवाएँ केवल 18 वर्ष या उससे अधिक आयु के लोगों के लिए हैं। खाता बनाते, नौकरी के लिए आवेदन करते या किसी
          इवेंट में पंजीकरण करते समय आप पुष्टि करते हैं कि आपकी आयु 18 वर्ष या अधिक है।
        </p>

        <h2>3. हम कौन-सा डेटा लेते हैं</h2>
        <ul>
          <li><strong>खाता:</strong> नाम, ईमेल, फ़ोन नंबर, कंपनी का नाम, पद, LinkedIn जैसे प्रोफ़ाइल लिंक।</li>
          <li><strong>नौकरी का आवेदन:</strong> नाम, ईमेल, फ़ोन, शहर, रेज़्यूमे, अनुभव, वर्तमान कंपनी, नोटिस अवधि, अपेक्षित वेतन और कंपनी के प्रश्नों के आपके उत्तर।</li>
          <li><strong>इवेंट पंजीकरण:</strong> नाम, ईमेल, फ़ोन, कंपनी, पेशा, शहर।</li>
          <li><strong>न्यूज़लेटर:</strong> ईमेल और (वैकल्पिक) नाम।</li>
          <li><strong>भुगतान:</strong> भुगतान Razorpay द्वारा होता है। हम कार्ड नंबर नहीं रखते।</li>
          <li><strong>अपने-आप मिलने वाली जानकारी:</strong> कौन-से पेज देखे गए, डिवाइस और ब्राउज़र का प्रकार। हमारी अपनी गिनती में आपका IP पता नहीं रखा जाता।</li>
        </ul>

        <h2>4. हम इसका उपयोग क्यों करते हैं</h2>
        <ul>
          <li>आपका खाता चलाने और आपकी माँगी हुई सेवा देने के लिए।</li>
          <li>आपका नौकरी का आवेदन उस कंपनी तक पहुँचाने के लिए जिसमें आपने आवेदन किया है।</li>
          <li>आपका इवेंट पंजीकरण उस आयोजक तक पहुँचाने के लिए।</li>
          <li>आपकी सहमति होने पर ही न्यूज़लेटर और सूचनाएँ भेजने के लिए।</li>
          <li>सुरक्षा, धोखाधड़ी की रोकथाम और क़ानूनी ज़िम्मेदारियों के लिए।</li>
        </ul>

        <h2>5. हम डेटा किसके साथ साझा करते हैं</h2>
        <p>
          हम आपका डेटा बेचते नहीं हैं। नौकरी का आवेदन संबंधित कंपनी को और इवेंट पंजीकरण संबंधित आयोजक को दिया जाता है।
          सेवा चलाने के लिए हम होस्टिंग, डेटाबेस, ईमेल, भुगतान, फ़ाइल स्टोरेज और AI सेवा देने वाली कंपनियों का उपयोग करते हैं।
          इनमें से कुछ भारत के बाहर (सिंगापुर, अमेरिका, जापान) स्थित हैं। पूरी सूची अंग्रेज़ी नीति के खंड 4 में है।
        </p>

        <h2>6. हम डेटा कितने समय तक रखते हैं</h2>
        <ul>
          <li>खाते का डेटा: जब तक आप खाता हटाते नहीं।</li>
          <li>नौकरी का आवेदन: निर्णय के 6 महीने बाद या नौकरी बंद होने के 12 महीने बाद हटा दिया जाता है।</li>
          <li>इवेंट पंजीकरण: इवेंट समाप्त होने के 12 महीने बाद आपकी जानकारी हटा दी जाती है।</li>
          <li>सुरक्षा लॉग: 12 महीने।</li>
          <li>खाते की गतिविधि (लॉग-इन, पासवर्ड या ईमेल बदलना, डेटा डाउनलोड): 12 महीने। खाता हटाने पर केवल यह रिकॉर्ड 3 वर्ष रखा जाता है कि खाता आपके अनुरोध पर हटाया गया; इसमें आपका नाम या ईमेल नहीं होता।</li>
          <li>हमारे कर्मचारियों ने क्या देखा या बदला, इसका रिकॉर्ड: 3 वर्ष। किसी अदालती मामले, शिकायत या जाँच के लिए ज़रूरी होने पर संबंधित लॉग मामला समाप्त होने तक रखे जाते हैं।</li>
        </ul>

        <h2>7. आपके अधिकार</h2>
        <ul>
          <li><strong>जानकारी पाने का अधिकार:</strong> आप अपने डेटा की प्रति ले सकते हैं। लॉग-इन होने पर खाते की सेटिंग में &quot;Download my data&quot; चुनें।</li>
          <li><strong>सुधार का अधिकार:</strong> आप ग़लत या अधूरी जानकारी ठीक करा सकते हैं।</li>
          <li><strong>हटाने का अधिकार:</strong> आप खाते की सेटिंग से अपना खाता और डेटा हटा सकते हैं।</li>
          <li><strong>सहमति वापस लेने का अधिकार:</strong> आप कभी भी सहमति वापस ले सकते हैं। यह उतना ही आसान है जितना सहमति देना।</li>
          <li><strong>नामांकन का अधिकार:</strong> आप किसी व्यक्ति को नामित कर सकते हैं जो आपकी मृत्यु या अक्षमता की स्थिति में आपके अधिकारों का उपयोग करे।</li>
          <li><strong>शिकायत का अधिकार:</strong> आप हमारे शिकायत अधिकारी से शिकायत कर सकते हैं।</li>
        </ul>
        <p>
          इन अधिकारों का उपयोग करने के लिए <Link href="/privacy/request">डेटा अनुरोध फ़ॉर्म</Link> भरें या{' '}
          <strong lang="en">privacy@udyaibase.com</strong> पर लिखें। हम 30 दिनों के भीतर उत्तर देते हैं।
        </p>

        <h2>8. शिकायत अधिकारी</h2>
        <p>
          नाम: लाहोरी वेंकटेश · पद: शिकायत अधिकारी (Grievance Officer) · ईमेल: <span lang="en">privacy@udyaibase.com</span><br />
          पता: Udyaibase Technologies Pvt Ltd, विजयवाड़ा, आंध्र प्रदेश, भारत
        </p>
        <p>
          यदि आप हमारे उत्तर से संतुष्ट नहीं हैं, तो आप भारतीय डेटा संरक्षण बोर्ड (Data Protection Board of India) में शिकायत कर सकते हैं।
        </p>

        <h2>9. कुकीज़</h2>
        <p>
          ज़रूरी कुकीज़ साइट चलाने के लिए हैं। विश्लेषण (Analytics) और मार्केटिंग कुकीज़ केवल आपकी सहमति के बाद चालू होती हैं।
          आप पेज के नीचे &quot;Cookie settings&quot; से अपनी पसंद कभी भी बदल सकते हैं। विवरण: <Link href="/cookie-policy" lang="en">Cookie Policy</Link>
        </p>
      </div>
    </div>
  );
}
