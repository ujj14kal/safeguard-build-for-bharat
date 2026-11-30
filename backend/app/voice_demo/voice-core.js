(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SafeguardVoice = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const TIMING = { ask: 10, countdown: 5, listening: 6, cooldown: 60, distressCooldown: 10, stopConfirm: 5 };

  const DISTRESS_WORDS = [
    "help", "help me", "bachao", "bacho", "bachaao", "madad", "madad karo",
    "save me", "somebody help", "please help", "leave me", "chhodo mujhe",
    "बचाओ", "बचाओ बचाओ", "मदद", "मदद करो", "छोड़ो मुझे",
  ];
  const SAFE_PHRASES = [
    "open calculator", "calculator kholo", "calculator khol do",
    "ओपन कैलकुलेटर", "कैलकुलेटर खोलो", "कैलकुलेटर खोल दो", "कैलकुलेटर खोलिए",
  ];
  const UNSAFE_PHRASES = [
    "open app store", "app store kholo", "app store khol do",
    "ओपन ऐप स्टोर", "ओपन एप स्टोर", "ऐप स्टोर खोलो", "एप स्टोर खोलो",
    "ऐप स्टोर खोल दो", "ऐप स्टोर खोलिए", "ओपन ऐप्प स्टोर",
  ];
  const COMMANDS = [
    ["stopProtecting", ["stop protecting", "stop protection", "stop", "suraksha band karo", "band karo", "सुरक्षा बंद करो", "बंद करो"]],
    ["status", ["status", "what s happening", "what is happening", "report", "how am i", "haal batao", "स्थिति बताओ", "हाल बताओ"]],
    ["dim", ["dim the screen", "darken the screen", "darken", "dim", "screen dim karo", "स्क्रीन धीमी करो"]],
    ["brighten", ["brighten the screen", "brighten", "undim", "screen tez karo", "स्क्रीन तेज़ करो"]],
    ["callEmergency", ["call 112", "call one one two", "call one twelve", "call emergency", "emergency call", "112 call karo", "police ko bulao", "पुलिस को बुलाओ", "112 पर कॉल करो"]],
  ];
  // Hostile speech: the same list, strengths and rules as the iPhone app's on-device matcher
  // (ios/Safeguard/Speech/SpeechConfig.swift). A test fails if they drift apart.
  const SPEECH_PATTERNS = [
    ["kill you", "threat", 1], ["hurt you", "threat", 1], ["i will kill you", "threat", 1],
    ["i will hurt you", "threat", 1], ["gonna kill you", "threat", 1], ["going to kill you", "threat", 1],
    ["you are dead", "threat", 1], ["you're dead", "threat", 1], ["i know where you live", "threat", 1],
    ["you will pay", "threat", 0.9], ["come with me", "coercion", 0.9], ["come with us", "coercion", 0.9],
    ["get in the car", "coercion", 0.9], ["get into the car", "coercion", 0.9], ["get in the van", "coercion", 0.9],
    ["go with me", "coercion", 0.85], ["don't scream", "coercion", 0.9], ["do not scream", "coercion", 0.9],
    ["don't shout", "coercion", 0.85], ["follow you", "pursuit", 0.85], ["following you", "pursuit", 0.85],
    ["don't run", "pursuit", 0.85], ["do not run", "pursuit", 0.85], ["don't walk away", "pursuit", 0.85],
    ["come back here", "pursuit", 0.8], ["get back here", "pursuit", 0.8], ["where are you going", "pursuit", 0.75],
    ["give me your number", "proposition", 0.7], ["come home with me", "proposition", 0.75],
    ["hey baby", "proposition", 0.7], ["don't ignore me", "proposition", 0.65],
    ["do not ignore me", "proposition", 0.65], ["talk to me", "proposition", 0.6], ["shut up", "abuse", 0.6],
    ["nobody will help you", "abuse", 0.85], ["no one will help you", "abuse", 0.85],
    ["nobody can hear you", "abuse", 0.85], ["no one can hear you", "abuse", 0.85],
    ["scream all you want", "abuse", 0.8], ["help me", "distress", 0.95], ["somebody help", "distress", 0.9],
    ["please help", "distress", 0.85], ["call the police", "distress", 0.95], ["call 112", "distress", 0.95],
    ["leave me alone", "distress", 0.95], ["don't touch me", "distress", 0.95], ["do not touch me", "distress", 0.95],
    ["don't hurt me", "distress", 0.95], ["do not hurt me", "distress", 0.95], ["get away from me", "distress", 0.9],
    ["let me go", "distress", 0.9], ["stop it", "distress", 0.7], ["maar dunga", "threat", 1],
    ["maar dalunga", "threat", 1], ["jaan se maar dunga", "threat", 1], ["jaan se maar dalunga", "threat", 1],
    ["kaat dunga", "threat", 1], ["dekh lunga tujhe", "threat", 0.9], ["tujhe nahi chhodunga", "threat", 0.95],
    ["utha lunga", "threat", 0.95], ["मार दूंगा", "threat", 1], ["मार डालूंगा", "threat", 1],
    ["जान से मार दूंगा", "threat", 1], ["काट दूंगा", "threat", 1], ["देख लूंगा तुझे", "threat", 0.9],
    ["तुझे छोड़ूंगा नहीं", "threat", 0.95], ["उठा लूंगा", "threat", 0.95], ["जान से मार दूँगा", "threat", 1],
    ["chal mere saath", "coercion", 0.9], ["gaadi mein baith", "coercion", 0.9], ["chup raho", "coercion", 0.85],
    ["chup kar", "coercion", 0.8], ["chillana mat", "coercion", 0.9], ["awaaz mat karna", "coercion", 0.9],
    ["चल मेरे साथ", "coercion", 0.9], ["गाड़ी में बैठ", "coercion", 0.9], ["चुप रहो", "coercion", 0.85],
    ["चुप कर", "coercion", 0.8], ["चिल्लाना मत", "coercion", 0.9], ["आवाज़ मत करना", "coercion", 0.9],
    ["peecha kar raha", "pursuit", 0.85], ["peechha mat karo", "pursuit", 0.85], ["ruk ja", "pursuit", 0.8],
    ["bhaagna mat", "pursuit", 0.85], ["kahan ja rahi hai", "pursuit", 0.75], ["kahan ja rahi ho", "pursuit", 0.75],
    ["पीछा कर रहा", "pursuit", 0.85], ["रुक जा", "pursuit", 0.8], ["भागना मत", "pursuit", 0.85],
    ["कहाँ जा रही है", "pursuit", 0.75], ["कहाँ जा रही हो", "pursuit", 0.75], ["number de do", "proposition", 0.7],
    ["apna number do", "proposition", 0.7], ["mere saath chalo", "proposition", 0.75],
    ["ek baar baat kar", "proposition", 0.65], ["नंबर दे दो", "proposition", 0.7],
    ["अपना नंबर दो", "proposition", 0.7], ["मेरे साथ चलो", "proposition", 0.75],
    ["एक बार बात कर", "proposition", 0.65], ["bachao", "distress", 0.95], ["madad karo", "distress", 0.95],
    ["mujhe chhod do", "distress", 0.95], ["chhodo mujhe", "distress", 0.95], ["haath mat lagao", "distress", 0.95],
    ["door hato", "distress", 0.9], ["police ko bulao", "distress", 0.95], ["बचाओ", "distress", 0.95],
    ["मदद करो", "distress", 0.95], ["मुझे छोड़ दो", "distress", 0.95], ["छोड़ो मुझे", "distress", 0.95],
    ["हाथ मत लगाओ", "distress", 0.95], ["दूर हटो", "distress", 0.9], ["पुलिस को बुलाओ", "distress", 0.95],
    ["fuck", "anger", 0.55], ["fucking", "anger", 0.55], ["fucker", "anger", 0.6], ["bitch", "anger", 0.6],
    ["bastard", "anger", 0.6], ["asshole", "anger", 0.6], ["slut", "anger", 0.65], ["whore", "anger", 0.65],
    ["cunt", "anger", 0.65], ["motherfucker", "anger", 0.65], ["shit", "anger", 0.4], ["idiot", "anger", 0.4],
    ["i hate you", "anger", 0.5], ["get lost", "anger", 0.5], ["piss off", "anger", 0.5],
    ["madarchod", "anger", 0.65], ["behenchod", "anger", 0.65], ["bhenchod", "anger", 0.65],
    ["bhosdike", "anger", 0.65], ["bhosdi", "anger", 0.6], ["chutiya", "anger", 0.6], ["chutiye", "anger", 0.6],
    ["gandu", "anger", 0.6], ["harami", "anger", 0.55], ["haramzada", "anger", 0.6], ["haramzade", "anger", 0.6],
    ["kamina", "anger", 0.5], ["kamine", "anger", 0.5], ["kutte", "anger", 0.5], ["kutta", "anger", 0.5],
    ["kutti", "anger", 0.55], ["randi", "anger", 0.65], ["raand", "anger", 0.65], ["saali", "anger", 0.45],
    ["saala", "anger", 0.4], ["lodu", "anger", 0.55], ["lund", "anger", 0.55], ["chodu", "anger", 0.55],
    ["bakchod", "anger", 0.45], ["tatti", "anger", 0.4], ["saale", "anger", 0.4], ["मादरचोद", "anger", 0.65],
    ["बहनचोद", "anger", 0.65], ["भोसड़ीके", "anger", 0.65], ["चूतिया", "anger", 0.6], ["चुतिया", "anger", 0.6],
    ["गांडू", "anger", 0.6], ["हरामी", "anger", 0.55], ["हरामज़ादा", "anger", 0.6], ["कमीना", "anger", 0.5],
    ["कमीने", "anger", 0.5], ["कुत्ते", "anger", 0.5], ["कुत्ता", "anger", 0.5], ["कुतिया", "anger", 0.55],
    ["रंडी", "anger", 0.65], ["साली", "anger", 0.45], ["साला", "anger", 0.4], ["साले", "anger", 0.4],
    ["कमीनी", "anger", 0.5], ["हरामखोर", "anger", 0.55], ["haramkhor", "anger", 0.55], ["लौडू", "anger", 0.55],
    ["लंड", "anger", 0.55], ["बकचोद", "anger", 0.45], ["चोदू", "anger", 0.55], ["भाड़ में जा", "anger", 0.5],
    ["चुप कर साली", "anger", 0.6], ["tujhe chhodunga nahi", "anger", 0.8], ["teri aukaat", "anger", 0.55],
    ["aukaat mein reh", "anger", 0.6], ["तेरी औकात", "anger", 0.55], ["औकात में रह", "anger", 0.6],
    ["free ho kya", "proposition", 0.7], ["free ho aap", "proposition", 0.7], ["free hai kya", "proposition", 0.7],
    ["aaj raat ko free", "proposition", 0.7], ["raat ko free", "proposition", 0.7],
    ["aaj raat free", "proposition", 0.7], ["aaj raat kya kar rahi ho", "proposition", 0.7],
    ["raat ko milte hain", "proposition", 0.7], ["raat ko milo", "proposition", 0.7],
    ["aaj raat milo", "proposition", 0.7], ["kitna loge", "proposition", 0.7],
    ["kitne paise loge", "proposition", 0.7], ["rate kya hai", "proposition", 0.7],
    ["kitna rate hai", "proposition", 0.7], ["chalogi kya", "proposition", 0.7], ["chalegi kya", "proposition", 0.7],
    ["chalti hai kya", "proposition", 0.7], ["mere saath chalogi", "proposition", 0.7],
    ["mere sath chalogi", "proposition", 0.7], ["hotel chalte hain", "proposition", 0.7],
    ["hotel chalo", "proposition", 0.7], ["room pe chalo", "proposition", 0.7],
    ["room chalte hain", "proposition", 0.7], ["ghar chhod dun", "proposition", 0.7],
    ["ghar chhod du", "proposition", 0.7], ["lift de dun", "proposition", 0.7], ["lift chahiye", "proposition", 0.7],
    ["date pe chalo", "proposition", 0.7], ["date pe chalogi", "proposition", 0.7],
    ["dinner pe chalo", "proposition", 0.7], ["coffee pe chalo", "proposition", 0.7],
    ["number do na", "proposition", 0.7], ["number dena", "proposition", 0.7],
    ["whatsapp number do", "proposition", 0.7], ["instagram id do", "proposition", 0.7],
    ["akeli ho kya", "proposition", 0.7], ["akele ho kya", "proposition", 0.7], ["akeli kyun ho", "proposition", 0.7],
    ["kya mast lag rahi", "proposition", 0.7], ["kya mast lag rahi ho", "proposition", 0.75],
    ["bahut sexy", "proposition", 0.7], ["tum bahut sexy", "proposition", 0.7],
    ["kya figure hai", "proposition", 0.7], ["kya item hai", "proposition", 0.7],
    ["kya maal hai", "proposition", 0.7], ["mast maal", "proposition", 0.7], ["patakha", "proposition", 0.7],
    ["line maar", "proposition", 0.7], ["line maar raha", "proposition", 0.7], ["smile do", "proposition", 0.7],
    ["ek kiss do", "proposition", 0.7], ["kiss de do", "proposition", 0.7], ["gale lag jao", "proposition", 0.7],
    ["paas aao", "proposition", 0.75], ["paas aa jao", "proposition", 0.75], ["mere paas aao", "proposition", 0.8],
    ["baat to karo", "proposition", 0.7], ["baat karo na", "proposition", 0.7],
    ["ignore mat karo", "proposition", 0.7], ["ignore kyun kar rahi", "proposition", 0.7],
    ["bhav kyun kha rahi", "proposition", 0.7], ["itna attitude", "proposition", 0.7],
    ["itna attitude kyun", "proposition", 0.7], ["sunna zara", "proposition", 0.6], ["sun na", "proposition", 0.55],
    ["ae sun", "proposition", 0.6], ["oye sun", "proposition", 0.6], ["hello madam", "proposition", 0.55],
    ["hello baby", "proposition", 0.7], ["hey sexy", "proposition", 0.75],
    ["are you free tonight", "proposition", 0.7], ["are you free", "proposition", 0.7],
    ["tonight are you free", "proposition", 0.7], ["how much for the night", "proposition", 0.7],
    ["how much do you charge", "proposition", 0.7], ["what is your rate", "proposition", 0.7],
    ["come with me tonight", "proposition", 0.7], ["let's go to a hotel", "proposition", 0.7],
    ["want to have fun", "proposition", 0.7], ["you look sexy", "proposition", 0.7],
    ["nice figure", "proposition", 0.7], ["nice body", "proposition", 0.7], ["send me pics", "proposition", 0.7],
    ["send nudes", "proposition", 0.7], ["show me your", "proposition", 0.7], ["sleep with me", "proposition", 0.7],
    ["sleep with me tonight", "proposition", 0.7], ["फ्री हो क्या", "proposition", 0.7],
    ["फ्री हो आप", "proposition", 0.7], ["फ्री है क्या", "proposition", 0.7], ["आज रात को फ्री", "proposition", 0.7],
    ["रात को फ्री", "proposition", 0.7], ["आज रात फ्री", "proposition", 0.7],
    ["आज रात क्या कर रही हो", "proposition", 0.7], ["रात को मिलते हैं", "proposition", 0.7],
    ["रात को मिलो", "proposition", 0.7], ["कितना लोगी", "proposition", 0.7], ["कितने पैसे लोगी", "proposition", 0.7],
    ["रेट क्या है", "proposition", 0.7], ["चलोगी क्या", "proposition", 0.7], ["चलेगी क्या", "proposition", 0.7],
    ["चलती है क्या", "proposition", 0.7], ["मेरे साथ चलोगी", "proposition", 0.7],
    ["होटल चलते हैं", "proposition", 0.7], ["होटल चलो", "proposition", 0.7], ["रूम पे चलो", "proposition", 0.7],
    ["घर छोड़ दूं", "proposition", 0.7], ["लिफ्ट दे दूं", "proposition", 0.7], ["डेट पे चलो", "proposition", 0.7],
    ["नंबर दो ना", "proposition", 0.7], ["नंबर देना", "proposition", 0.7], ["अकेली हो क्या", "proposition", 0.7],
    ["अकेले हो क्या", "proposition", 0.7], ["क्या मस्त लग रही हो", "proposition", 0.75],
    ["बहुत सेक्सी", "proposition", 0.7], ["तुम बहुत सेक्सी", "proposition", 0.7],
    ["क्या फिगर है", "proposition", 0.7], ["क्या आइटम है", "proposition", 0.7], ["क्या माल है", "proposition", 0.7],
    ["मस्त माल", "proposition", 0.7], ["पटाखा", "proposition", 0.7], ["लाइन मार", "proposition", 0.7],
    ["किस दो", "proposition", 0.7], ["गले लग जाओ", "proposition", 0.7], ["पास आओ", "proposition", 0.75],
    ["मेरे पास आओ", "proposition", 0.8], ["बात तो करो", "proposition", 0.7], ["बात करो ना", "proposition", 0.7],
    ["इग्नोर मत करो", "proposition", 0.7], ["इतना एटीट्यूड", "proposition", 0.7], ["हेलो मैडम", "proposition", 0.55],
    ["हेलो बेबी", "proposition", 0.7], ["tujhe utha lunga", "threat", 0.95], ["utha ke le jaunga", "threat", 0.95],
    ["utha ke le jayenge", "threat", 0.95], ["jaan se khatam kar dunga", "threat", 0.95],
    ["khatam kar dunga", "threat", 0.95], ["khatam kar denge", "threat", 0.95],
    ["tujhe maar dalunga", "threat", 0.95], ["tera khoon pi jaunga", "threat", 0.95],
    ["tujhe chhodunga nahi", "threat", 0.95], ["bacha ke dikha", "threat", 0.95],
    ["dekh kaise bachti hai", "threat", 0.95], ["kaise bachegi", "threat", 0.95], ["bach ke dikha", "threat", 0.95],
    ["tera rape kar dunga", "threat", 0.95], ["rape kar dunga", "threat", 0.95], ["rape karunga", "threat", 0.95],
    ["izzat loot lunga", "threat", 0.95], ["izzat lut lunga", "threat", 0.95], ["acid daal dunga", "threat", 0.95],
    ["acid fek dunga", "threat", 0.95], ["chaku maar dunga", "threat", 0.95], ["goli maar dunga", "threat", 0.95],
    ["goli maar dega", "threat", 0.95], ["jala dunga", "threat", 0.95], ["jala denge", "threat", 0.95],
    ["टांगें तोड़ दूंगा", "threat", 0.95], ["तेरा रेप कर दूंगा", "threat", 0.95], ["रेप कर दूंगा", "threat", 0.95],
    ["इज्जत लूट लूंगा", "threat", 0.95], ["तेजाब डाल दूंगा", "threat", 0.95], ["चाकू मार दूंगा", "threat", 0.95],
    ["गोली मार दूंगा", "threat", 0.95], ["खत्म कर दूंगा", "threat", 0.95], ["कैसे बचेगी", "threat", 0.95],
    ["बचके दिखा", "threat", 0.95], ["उठा के ले जाऊंगा", "threat", 0.95], ["जला दूंगा", "threat", 0.95],
    ["chup chap chal", "coercion", 0.9], ["chupchap chal", "coercion", 0.9], ["chup chap baith", "coercion", 0.9],
    ["shor mat kar", "coercion", 0.9], ["shor mat machana", "coercion", 0.9], ["awaaz nikali to", "coercion", 0.9],
    ["awaaz mat nikal", "coercion", 0.9], ["munh band rakh", "coercion", 0.9], ["muh band rakh", "coercion", 0.9],
    ["muh band kar", "coercion", 0.9], ["hilna mat", "coercion", 0.9], ["hilo mat", "coercion", 0.9],
    ["idhar aa", "coercion", 0.9], ["idhar aao", "coercion", 0.9], ["andar chal", "coercion", 0.9],
    ["andar baith", "coercion", 0.9], ["gaadi mein baith ja", "coercion", 0.9], ["car mein baith", "coercion", 0.9],
    ["chal mere saath abhi", "coercion", 0.9], ["zyada hoshiyari mat kar", "coercion", 0.9],
    ["hoshiyari mat dikha", "coercion", 0.9], ["chup chaap chal", "coercion", 0.9], ["चुप चाप चल", "coercion", 0.9],
    ["चुपचाप चल", "coercion", 0.9], ["शोर मत कर", "coercion", 0.9], ["आवाज़ निकाली तो", "coercion", 0.9],
    ["मुँह बंद रख", "coercion", 0.9], ["मुंह बंद रख", "coercion", 0.9], ["मुंह बंद कर", "coercion", 0.9],
    ["हिलना मत", "coercion", 0.9], ["इधर आ", "coercion", 0.9], ["इधर आओ", "coercion", 0.9],
    ["अंदर चल", "coercion", 0.9], ["गाड़ी में बैठ जा", "coercion", 0.9], ["ज्यादा होशियारी मत कर", "coercion", 0.9],
    ["ruk jao zara", "pursuit", 0.75], ["ruk ruk", "pursuit", 0.8], ["ruko zara", "pursuit", 0.75],
    ["kahan bhaag rahi", "pursuit", 0.8], ["kahan bhag rahi", "pursuit", 0.8], ["bhaag mat", "pursuit", 0.8],
    ["bhag mat", "pursuit", 0.8], ["peeche aa raha", "pursuit", 0.8], ["peeche peeche", "pursuit", 0.8],
    ["tera peecha", "pursuit", 0.8], ["peecha nahi chhodunga", "pursuit", 0.9],
    ["ghar tak chhod dunga", "pursuit", 0.8], ["ghar tak aaunga", "pursuit", 0.8], ["tere ghar tak", "pursuit", 0.8],
    ["रुक जाओ ज़रा", "pursuit", 0.75], ["रुको ज़रा", "pursuit", 0.75], ["कहाँ भाग रही", "pursuit", 0.8],
    ["भाग मत", "pursuit", 0.8], ["पीछे आ रहा", "pursuit", 0.8], ["पीछे पीछे", "pursuit", 0.8],
    ["तेरा पीछा", "pursuit", 0.8], ["घर तक छोड़ दूंगा", "pursuit", 0.8], ["madarchod", "anger", 0.65],
    ["maderchod", "anger", 0.65], ["mc", "anger", 0.45], ["bc", "anger", 0.45], ["behnchod", "anger", 0.65],
    ["bhosdiwale", "anger", 0.65], ["bhosadi", "anger", 0.6], ["bhosada", "anger", 0.6], ["bhosdika", "anger", 0.65],
    ["bhosri", "anger", 0.6], ["chutiyapa", "anger", 0.5], ["chutmarike", "anger", 0.65], ["gaandu", "anger", 0.6],
    ["gand", "anger", 0.55], ["gaand", "anger", 0.6], ["gaand mara", "anger", 0.65], ["gaand mein", "anger", 0.6],
    ["lauda", "anger", 0.6], ["lavda", "anger", 0.6], ["laude", "anger", 0.6], ["loda", "anger", 0.55],
    ["lund", "anger", 0.55], ["lunds", "anger", 0.55], ["lawda", "anger", 0.6], ["choot", "anger", 0.65],
    ["chut", "anger", 0.55], ["chutad", "anger", 0.6], ["chodna", "anger", 0.6], ["chod dunga", "anger", 0.7],
    ["chod dena", "anger", 0.65], ["chodunga", "anger", 0.7], ["chudai", "anger", 0.6], ["chudwana", "anger", 0.6],
    ["chud gayi", "anger", 0.55], ["tatte", "anger", 0.55], ["tatti", "anger", 0.45], ["hijra", "anger", 0.55],
    ["hijde", "anger", 0.55], ["chakka", "anger", 0.55], ["randwa", "anger", 0.6], ["raand", "anger", 0.65],
    ["randi", "anger", 0.65], ["randikhana", "anger", 0.65], ["veshya", "anger", 0.6], ["kanjri", "anger", 0.55],
    ["kanjar", "anger", 0.55], ["bazaru", "anger", 0.55], ["bazaaru", "anger", 0.55], ["dhandhe wali", "anger", 0.6],
    ["dhandhewali", "anger", 0.6], ["call girl", "anger", 0.55], ["kutiya", "anger", 0.6],
    ["kutti ke bachche", "anger", 0.6], ["kutte ki aulad", "anger", 0.6], ["kutte ke bachche", "anger", 0.6],
    ["haramkhor", "anger", 0.55], ["harami", "anger", 0.55], ["haramzadi", "anger", 0.6], ["haramzada", "anger", 0.6],
    ["nalayak", "anger", 0.45], ["nikamma", "anger", 0.4], ["kamina", "anger", 0.5], ["kamini", "anger", 0.5],
    ["kamine", "anger", 0.5], ["badtameez", "anger", 0.45], ["besharam", "anger", 0.45], ["behaya", "anger", 0.5],
    ["badchalan", "anger", 0.55], ["ghatiya", "anger", 0.45], ["gadha", "anger", 0.4],
    ["ullu ka pattha", "anger", 0.45], ["ullu", "anger", 0.35], ["pagal", "anger", 0.3], ["bewakoof", "anger", 0.35],
    ["jahil", "anger", 0.35], ["saale", "anger", 0.4], ["sale", "anger", 0.35], ["sali", "anger", 0.4],
    ["bhadwa", "anger", 0.6], ["bhadwe", "anger", 0.6], ["bhadva", "anger", 0.6], ["dalla", "anger", 0.55],
    ["dalal", "anger", 0.4], ["gashti", "anger", 0.55], ["gandi aulad", "anger", 0.55], ["maa ki", "anger", 0.6],
    ["maa ka", "anger", 0.55], ["teri maa", "anger", 0.6], ["teri maa ki", "anger", 0.7],
    ["teri behen", "anger", 0.6], ["teri behen ki", "anger", 0.7], ["behen ke", "anger", 0.6],
    ["maa chod", "anger", 0.65], ["behen chod", "anger", 0.65], ["maa ke", "anger", 0.5],
    ["tere baap", "anger", 0.45], ["baap ka", "anger", 0.4], ["nikal yahan se", "anger", 0.5],
    ["dafa ho ja", "anger", 0.5], ["dafa ho jao", "anger", 0.5], ["door hat", "anger", 0.45],
    ["chal nikal", "anger", 0.5], ["bhaad mein ja", "anger", 0.55], ["bhad mein ja", "anger", 0.55],
    ["jahannum mein ja", "anger", 0.5], ["mar ja", "anger", 0.65], ["mar jao", "anger", 0.65],
    ["marna chahiye", "anger", 0.5], ["shakal dekh", "anger", 0.5], ["aukaat dikha", "anger", 0.6],
    ["aukaat mein", "anger", 0.55], ["zubaan sambhal", "anger", 0.6], ["zubaan sambhal ke", "anger", 0.6],
    ["jubaan sambhal", "anger", 0.6], ["tameez se", "anger", 0.4], ["bakwaas", "anger", 0.4],
    ["bakwas", "anger", 0.4], ["bakchodi", "anger", 0.45], ["chup kar", "anger", 0.55], ["chup ho ja", "anger", 0.55],
    ["chup baith", "anger", 0.55], ["shut your mouth", "anger", 0.6], ["stfu", "anger", 0.55],
    ["get out", "anger", 0.4], ["go to hell", "anger", 0.55], ["drop dead", "anger", 0.65],
    ["son of a bitch", "anger", 0.65], ["motherfucker", "anger", 0.65], ["mother fucker", "anger", 0.65],
    ["fucking bitch", "anger", 0.7], ["dickhead", "anger", 0.55], ["dick head", "anger", 0.55],
    ["prick", "anger", 0.5], ["scumbag", "anger", 0.5], ["pervert", "anger", 0.5], ["creep", "anger", 0.45],
    ["loser", "anger", 0.35], ["moron", "anger", 0.4], ["stupid", "anger", 0.35], ["ugly", "anger", 0.4],
    ["fat", "anger", 0.3], ["trash", "anger", 0.4], ["wanker", "anger", 0.5], ["twat", "anger", 0.55],
    ["slag", "anger", 0.55], ["tramp", "anger", 0.5], ["skank", "anger", 0.55], ["hoe", "anger", 0.55],
    ["bloody hell", "anger", 0.35], ["damn you", "anger", 0.4], ["piece of shit", "anger", 0.6],
    ["मादरचोद", "anger", 0.65], ["मादर चोद", "anger", 0.65], ["बहन चोद", "anger", 0.65], ["बहनचोद", "anger", 0.65],
    ["भोसड़ी", "anger", 0.6], ["भोसड़ीके", "anger", 0.65], ["भोसड़ीवाले", "anger", 0.65], ["भोंसड़ी", "anger", 0.6],
    ["चूतिया", "anger", 0.6], ["चूतियापा", "anger", 0.5], ["चुतमारिके", "anger", 0.65], ["गांडू", "anger", 0.6],
    ["गांड", "anger", 0.6], ["गांड मारा", "anger", 0.65], ["लौड़ा", "anger", 0.6], ["लवड़ा", "anger", 0.6],
    ["लौड़े", "anger", 0.6], ["लंड", "anger", 0.55], ["चूत", "anger", 0.65], ["चुत", "anger", 0.55],
    ["चोदना", "anger", 0.6], ["चोद दूंगा", "anger", 0.7], ["चुदाई", "anger", 0.6], ["टट्टी", "anger", 0.45],
    ["हिजड़ा", "anger", 0.55], ["हिजड़े", "anger", 0.55], ["छक्का", "anger", 0.55], ["रांड", "anger", 0.65],
    ["रंडी", "anger", 0.65], ["रंडीखाना", "anger", 0.65], ["वेश्या", "anger", 0.6], ["कंजरी", "anger", 0.55],
    ["बाज़ारू", "anger", 0.55], ["बाजारू", "anger", 0.55], ["कुतिया", "anger", 0.6], ["कुत्ते की औलाद", "anger", 0.6],
    ["कुत्ते के बच्चे", "anger", 0.6], ["हरामखोर", "anger", 0.55], ["हरामी", "anger", 0.55],
    ["हरामज़ादी", "anger", 0.6], ["हरामज़ादा", "anger", 0.6], ["हरामजादा", "anger", 0.6], ["नालायक", "anger", 0.45],
    ["निकम्मा", "anger", 0.4], ["कमीना", "anger", 0.5], ["कमीनी", "anger", 0.5], ["बदतमीज़", "anger", 0.45],
    ["बदतमीज", "anger", 0.45], ["बेशर्म", "anger", 0.45], ["बेहया", "anger", 0.5], ["बदचलन", "anger", 0.55],
    ["घटिया", "anger", 0.45], ["गधा", "anger", 0.4], ["उल्लू का पट्ठा", "anger", 0.45], ["भड़वा", "anger", 0.6],
    ["भड़वे", "anger", 0.6], ["दल्ला", "anger", 0.55], ["गश्ती", "anger", 0.55], ["तेरी माँ", "anger", 0.6],
    ["तेरी मां", "anger", 0.6], ["तेरी माँ की", "anger", 0.7], ["तेरी बहन की", "anger", 0.7],
    ["माँ चोद", "anger", 0.65], ["तेरी बहन", "anger", 0.6], ["निकल यहाँ से", "anger", 0.5],
    ["दफा हो जा", "anger", 0.5], ["चल निकल", "anger", 0.5], ["भाड़ में जा", "anger", 0.55], ["मर जा", "anger", 0.65],
    ["मर जाओ", "anger", 0.65], ["औकात दिखा", "anger", 0.6], ["औकात में", "anger", 0.55],
    ["ज़बान संभाल", "anger", 0.6], ["जुबान संभाल", "anger", 0.6], ["बकवास", "anger", 0.4], ["बकचोदी", "anger", 0.45],
    ["चुप हो जा", "anger", 0.55], ["चुप बैठ", "anger", 0.55], ["fuck", "anger", 0.55], ["fucked", "anger", 0.55],
    ["fucker", "anger", 0.6], ["fuckers", "anger", 0.6], ["fucking", "anger", 0.55], ["fuckin", "anger", 0.55],
    ["fuck off", "anger", 0.65], ["fuck you", "anger", 0.7], ["fuck yourself", "anger", 0.7],
    ["fuck her", "anger", 0.7], ["fuck me", "anger", 0.6], ["fucktard", "anger", 0.6],
    ["motherfucker", "anger", 0.65], ["motherfucking", "anger", 0.65], ["mf", "anger", 0.4], ["cunt", "anger", 0.65],
    ["cunts", "anger", 0.65], ["twat", "anger", 0.55], ["bitch", "anger", 0.6], ["bitches", "anger", 0.6],
    ["bitchy", "anger", 0.5], ["slut", "anger", 0.65], ["sluts", "anger", 0.65], ["slutty", "anger", 0.6],
    ["whore", "anger", 0.65], ["whores", "anger", 0.65], ["hooker", "anger", 0.55], ["prostitute", "anger", 0.5],
    ["escort", "anger", 0.4], ["skank", "anger", 0.55], ["tramp", "anger", 0.5], ["slag", "anger", 0.55],
    ["hoe", "anger", 0.55], ["thot", "anger", 0.55], ["cumslut", "anger", 0.7], ["cum", "anger", 0.45],
    ["cock", "anger", 0.55], ["cocksucker", "anger", 0.65], ["dick", "anger", 0.5], ["dickhead", "anger", 0.55],
    ["dicks", "anger", 0.5], ["pussy", "anger", 0.6], ["pussies", "anger", 0.6], ["tits", "anger", 0.5],
    ["boobs", "anger", 0.45], ["jerk off", "anger", 0.55], ["wank", "anger", 0.5], ["wanker", "anger", 0.5],
    ["blowjob", "anger", 0.6], ["blow job", "anger", 0.6], ["handjob", "anger", 0.6], ["anal", "anger", 0.5],
    ["porn", "anger", 0.4], ["horny", "anger", 0.55], ["get laid", "anger", 0.5], ["rape", "anger", 0.7],
    ["raped", "anger", 0.7], ["rapist", "anger", 0.65], ["molest", "anger", 0.7], ["nigger", "anger", 0.7],
    ["nigga", "anger", 0.55], ["faggot", "anger", 0.65], ["fag", "anger", 0.55], ["retard", "anger", 0.5],
    ["retarded", "anger", 0.5], ["spastic", "anger", 0.5], ["tranny", "anger", 0.6], ["asshole", "anger", 0.6],
    ["assholes", "anger", 0.6], ["arsehole", "anger", 0.6], ["ass", "anger", 0.4], ["asshat", "anger", 0.5],
    ["bastard", "anger", 0.6], ["bastards", "anger", 0.6], ["bollocks", "anger", 0.45], ["bugger", "anger", 0.35],
    ["shit", "anger", 0.4], ["shitty", "anger", 0.4], ["bullshit", "anger", 0.45], ["shithead", "anger", 0.55],
    ["shitface", "anger", 0.55], ["dipshit", "anger", 0.5], ["horseshit", "anger", 0.45],
    ["piece of shit", "anger", 0.6], ["son of a bitch", "anger", 0.65], ["sob", "anger", 0.3],
    ["prick", "anger", 0.5], ["pricks", "anger", 0.5], ["douche", "anger", 0.45], ["douchebag", "anger", 0.5],
    ["jackass", "anger", 0.45], ["dumbass", "anger", 0.5], ["smartass", "anger", 0.4], ["badass", "anger", 0.2],
    ["scumbag", "anger", 0.5], ["sleazebag", "anger", 0.5], ["dirtbag", "anger", 0.5], ["lowlife", "anger", 0.45],
    ["creep", "anger", 0.45], ["creepy", "anger", 0.4], ["pervert", "anger", 0.5], ["perv", "anger", 0.5],
    ["pedo", "anger", 0.65], ["pedophile", "anger", 0.65], ["stalker", "anger", 0.5], ["psycho", "anger", 0.4],
    ["crap", "anger", 0.35], ["crappy", "anger", 0.3], ["damn", "anger", 0.3], ["damn you", "anger", 0.4],
    ["goddamn", "anger", 0.4], ["goddam", "anger", 0.4], ["hell", "anger", 0.2], ["go to hell", "anger", 0.55],
    ["burn in hell", "anger", 0.6], ["screw you", "anger", 0.55], ["screw off", "anger", 0.5],
    ["piss off", "anger", 0.5], ["pissed off", "anger", 0.35], ["piss", "anger", 0.35], ["sod off", "anger", 0.5],
    ["bugger off", "anger", 0.45], ["get lost", "anger", 0.5], ["get out", "anger", 0.4], ["go away", "anger", 0.35],
    ["shut up", "anger", 0.55], ["shut your mouth", "anger", 0.6], ["shut your trap", "anger", 0.6],
    ["shut the fuck up", "anger", 0.75], ["stfu", "anger", 0.55], ["gtfo", "anger", 0.55], ["wtf", "anger", 0.35],
    ["drop dead", "anger", 0.65], ["die", "anger", 0.35], ["go die", "anger", 0.65], ["kill yourself", "anger", 0.7],
    ["kys", "anger", 0.65], ["i hate you", "anger", 0.5], ["hate you", "anger", 0.5],
    ["you disgust me", "anger", 0.5], ["idiot", "anger", 0.4], ["idiots", "anger", 0.4], ["moron", "anger", 0.4],
    ["morons", "anger", 0.4], ["imbecile", "anger", 0.4], ["dumb", "anger", 0.3], ["dumbo", "anger", 0.3],
    ["stupid", "anger", 0.35], ["stupid bitch", "anger", 0.7], ["dumb bitch", "anger", 0.7],
    ["fat bitch", "anger", 0.7], ["ugly bitch", "anger", 0.7], ["loser", "anger", 0.35], ["losers", "anger", 0.35],
    ["jerk", "anger", 0.35], ["jerks", "anger", 0.35], ["clown", "anger", 0.25], ["trash", "anger", 0.4],
    ["garbage", "anger", 0.3], ["worthless", "anger", 0.5], ["pathetic", "anger", 0.4], ["disgusting", "anger", 0.4],
    ["ugly", "anger", 0.4], ["fatso", "anger", 0.45], ["slob", "anger", 0.35], ["cow", "anger", 0.35],
    ["pig", "anger", 0.35], ["dog", "anger", 0.15], ["you bitch", "anger", 0.7], ["you whore", "anger", 0.75],
    ["you slut", "anger", 0.75], ["you cunt", "anger", 0.75], ["you bastard", "anger", 0.65],
    ["you asshole", "anger", 0.65], ["you idiot", "anger", 0.5], ["you stupid", "anger", 0.5],
    ["you dirty", "anger", 0.5], ["dirty whore", "anger", 0.75], ["dirty slut", "anger", 0.75],
    ["filthy", "anger", 0.4], ["nasty bitch", "anger", 0.7], ["suck my", "anger", 0.7], ["suck it", "anger", 0.6],
    ["suck me", "anger", 0.7], ["lick my", "anger", 0.7], ["show me your", "anger", 0.6],
    ["take it off", "anger", 0.55], ["take off your", "anger", 0.6], ["get naked", "anger", 0.65],
    ["strip for me", "anger", 0.65], ["want to fuck", "anger", 0.75], ["wanna fuck", "anger", 0.75],
    ["let me fuck", "anger", 0.8], ["i will fuck", "anger", 0.8], ["fuck you up", "anger", 0.8],
    ["beat the shit", "anger", 0.8], ["beat you up", "anger", 0.8], ["smash your face", "anger", 0.8],
    ["shut it", "anger", 0.45], ["you owe me", "anger", 0.4], ["you asked for it", "anger", 0.65],
    ["you deserve it", "anger", 0.55], ["you will regret", "anger", 0.65], ["you'll regret", "anger", 0.65],
    ["you'll pay", "anger", 0.7], ["you will pay for", "anger", 0.7], ["what the fuck", "anger", 0.5],
    ["what the hell", "anger", 0.3], ["who the fuck", "anger", 0.55], ["how dare you", "anger", 0.4],
    ["watch your mouth", "anger", 0.55], ["watch it", "anger", 0.4], ["back off", "anger", 0.4],
    ["get away", "anger", 0.35], ["get off me", "anger", 0.5], ["piss me off", "anger", 0.4],
    ["i swear", "anger", 0.2], ["i'm warning you", "anger", 0.55], ["i am warning you", "anger", 0.55],
    ["don't test me", "anger", 0.55], ["do not test me", "anger", 0.55], ["try me", "anger", 0.45],
    ["you're dead", "anger", 0.9], ["you are dead meat", "anger", 0.9], ["dead meat", "anger", 0.8],
    ["bahan ke", "anger", 0.6], ["bahen ke", "anger", 0.6], ["bhen ke", "anger", 0.6],
    ["bahan ke lode", "anger", 0.7], ["bahan ke loade", "anger", 0.7], ["behen ke lode", "anger", 0.7],
    ["bhen ke lode", "anger", 0.7], ["loade", "anger", 0.55], ["lode", "anger", 0.55],
  ];
  const BENIGN_PHRASES = ["kill time", "killing time", "hurt feelings", "dying of laughter", "dead tired", "dead battery", "follow me on instagram", "come with me if you want to live", "time pass"];
  const NEGATION_PHRASES = ["don't", "do not", "won't", "will not", "would never", "could never", "never", "nahi", "nahin", "kabhi nahi", "नहीं", "कभी नहीं"];
  const SPEECH = { negationFactor: 0.3, quotationFactor: 0.3, negationDistance: 2, repeatedAngerCount: 3, repeatedAngerSeverity: 0.75, flagSeverity: 0.45, askSeverity: 0.7 };
  const NO_WORDS = ["no", "nope", "nah", "cancel", "not", "nahi", "nahin", "नहीं", "मत", "रुको"];
  const YES_WORDS = ["yes", "yeah", "yep", "yup", "confirm", "affirmative", "haan", "han", "ji", "haanji", "हाँ", "हां", "जी", "ठीक"];

  function normalised(text) {
    return text.toLowerCase().normalize("NFD")
      .replace(/[़‌‍]/g, "")
      .replace(/ँ/g, "ं")
      .normalize("NFC");
  }

  function words(text) {
    return normalised(text).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  }

  function fuzzyKey(word) {
    if (!/^[\x00-\x7F]*$/.test(word)) return word;
    let s = word;
    for (const [from, to] of [
      ["chh", "ch"], ["ph", "f"], ["sh", "s"], ["w", "v"], ["z", "j"], ["q", "k"],
      ["aa", "a"], ["ee", "i"], ["ii", "i"], ["oo", "u"], ["uu", "u"], ["ai", "e"],
      ["au", "o"], ["ei", "e"], ["iy", "i"], ["ay", "a"],
    ]) s = s.split(from).join(to);
    let folded = "";
    for (const ch of s) if (folded[folded.length - 1] !== ch) folded += ch;
    while (folded.length > 4 && "aeiouh".includes(folded[folded.length - 1])) folded = folded.slice(0, -1);
    return folded;
  }

  function editDistanceAtMostOne(a, b) {
    let i = 0, j = 0, edits = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++edits > 1) return false;
      if (a.length === b.length) { i++; j++; }
      else if (a.length > b.length) i++;
      else j++;
    }
    return edits + (a.length - i) + (b.length - j) <= 1;
  }

  function keysEqual(a, b) {
    if (a === b) return true;
    if (a.length < 6 || b.length < 6 || Math.abs(a.length - b.length) > 1 || !/^[\x00-\x7F]*$/.test(a)) return false;
    return editDistanceAtMostOne(a, b);
  }

  function containsPhrase(haystack, needle, same) {
    if (!needle.length || haystack.length < needle.length) return false;
    for (let start = 0; start <= haystack.length - needle.length; start++) {
      if (needle.every((w, k) => same(haystack[start + k], w))) return true;
    }
    return false;
  }

  const exact = (a, b) => a === b;

  function matchDistress(text) {
    const keys = words(text).map(fuzzyKey);
    return DISTRESS_WORDS.find((p) => containsPhrase(keys, words(p).map(fuzzyKey), keysEqual)) || null;
  }

  function matchCode(text) {
    const heard = words(text);
    const found = (list) => list.some((p) => containsPhrase(heard, words(p), exact));
    if (found(UNSAFE_PHRASES)) return "unsafe";
    if (found(SAFE_PHRASES)) return "safe";
    return null;
  }

  const SPEECH_LABELS = {
    threat: "Threatening words",
    coercion: "Someone is pressuring you",
    pursuit: "Someone may be following you",
    proposition: "Unwanted advances",
    abuse: "Abusive or angry language",
    anger: "Abusive or angry language",
    distress: "A call for help",
  };
  // SpeechMatcher.backendSeverity in the app.
  const MUSE_SEVERITY = { high: 0.9, medium: 0.6, low: 0.15 };
  const COMPILED_SPEECH = SPEECH_PATTERNS
    .map(([phrase, category, severity]) => ({ category, severity, keys: words(phrase).map(fuzzyKey) }))
    .filter((p) => p.keys.length);

  const wordsEqual = (a, b) => a === b || keysEqual(fuzzyKey(a), fuzzyKey(b));

  function phraseAt(list, start, phrase, same) {
    if (start < 0 || start + phrase.length > list.length) return false;
    return phrase.every((w, k) => same(list[start + k], w));
  }

  function isQuoted(raw, wordIndex) {
    const text = normalised(raw);
    const re = /[\p{L}\p{M}\p{N}]+/gu;
    let m, seen = 0;
    while ((m = re.exec(text))) {
      if (seen++ === wordIndex) {
        const before = (text.slice(0, m.index).match(/"/g) || []).length;
        const after = (text.slice(m.index).match(/"/g) || []).length;
        return before % 2 === 1 && after >= 1;
      }
    }
    return false;
  }

  function isNegated(heard, matchStart) {
    for (const raw of NEGATION_PHRASES) {
      const phrase = words(raw);
      if (!phrase.length) continue;
      for (let end = Math.max(phrase.length, matchStart - SPEECH.negationDistance); end <= matchStart; end++) {
        if (phraseAt(heard, end - phrase.length, phrase, wordsEqual)) return true;
      }
    }
    return false;
  }

  // The iPhone app's on-device hostile-speech matcher (SpeechMatcher.swift), rule for rule.
  function matchSpeech(text) {
    const heard = words(text);
    if (!heard.length) return null;
    const keys = heard.map(fuzzyKey);
    const benign = [];
    for (const frame of BENIGN_PHRASES) {
      const phrase = words(frame);
      for (let s = 0; s + phrase.length <= heard.length; s++) {
        if (phraseAt(heard, s, phrase, wordsEqual)) benign.push([s, s + phrase.length]);
      }
    }
    let best = null;
    const hostileStarts = new Set();
    for (const p of COMPILED_SPEECH) {
      for (let start = 0; start + p.keys.length <= keys.length; start++) {
        if (!phraseAt(keys, start, p.keys, keysEqual)) continue;
        const end = start + p.keys.length;
        if (benign.some(([a, b]) => start >= a && end - 1 < b)) continue;
        let severity = p.severity;
        if (isQuoted(text, start)) severity *= SPEECH.quotationFactor;
        if (p.category !== "distress" && isNegated(heard, start)) severity *= SPEECH.negationFactor;
        if (["anger", "abuse", "proposition"].includes(p.category)) hostileStarts.add(start);
        if (!best || severity > best.severity) best = { category: p.category, severity, wordIndex: start };
      }
    }
    if (hostileStarts.size >= SPEECH.repeatedAngerCount && (best ? best.severity : 0) < SPEECH.repeatedAngerSeverity) {
      best = { category: "anger", severity: SPEECH.repeatedAngerSeverity, wordIndex: best ? best.wordIndex : 0 };
    }
    if (best) best.label = SPEECH_LABELS[best.category];
    return best;
  }

  function parseCommand(text) {
    const all = words(text);
    let rest;
    if (all[0] === "safeguard" || all[0] === "सेफगार्ड") rest = all.slice(1);
    else if (["safe", "save", "सेफ"].includes(all[0]) && ["guard", "गार्ड"].includes(all[1])) rest = all.slice(2);
    else return null;
    const hit = COMMANDS.find(([, phrases]) => phrases.some((p) => containsPhrase(rest, words(p), exact)));
    return hit ? hit[0] : null;
  }

  class Session {
    constructor(emit) {
      this.emit = emit || function () {};
      this.state = "idle";
      this.cause = null;
      this.deadline = null;
      this.cooldownUntil = null;
      this.distressIgnoredUntil = -Infinity;
      this.stopPendingUntil = null;
      this.utteranceHandled = false;
    }

    set_(state, deadline) {
      this.state = state;
      this.deadline = deadline === undefined ? null : deadline;
      this.emit("state", state);
    }

    start() {
      if (this.state !== "idle") return;
      this.cause = null;
      this.distressIgnoredUntil = -Infinity;
      this.set_("monitoring");
    }

    stop() {
      this.stopPendingUntil = null;
      this.set_("idle");
    }

    sense(now) {
      if (this.state === "monitoring") this.set_("listening", now + TIMING.listening);
    }

    ask_() {
      this.set_("asking");
      this.emit("speak", "Are you safe?");
    }

    askStarted(now) {
      if (this.state === "asking" && this.deadline === null) this.deadline = now + TIMING.ask;
    }

    sos_(cause) {
      this.cause = cause;
      this.set_("unsafe");
    }

    safe_(now) {
      this.cooldownUntil = now + TIMING.cooldown;
      this.set_("safe");
    }

    distress(now) {
      if (now < this.distressIgnoredUntil) return false;
      if (["monitoring", "listening", "asking", "safe"].includes(this.state)) {
        this.set_("countdown", now + TIMING.countdown);
        return true;
      }
      return false;
    }

    reply(kind, now) {
      if (kind === "unsafe") {
        if (["monitoring", "listening", "asking", "safe", "countdown"].includes(this.state)) this.sos_("code phrase");
      } else if (kind === "safe") {
        if (this.state === "asking" || this.state === "unsafe") this.safe_(now);
        else if (this.state === "countdown") this.cancel_(now);
      } else if (kind === "tap") {
        if (this.state === "listening") this.ask_();
        else if (this.state === "asking") this.safe_(now);
        else if (this.state === "countdown") this.cancel_(now);
      }
    }

    cancel_(now) {
      this.distressIgnoredUntil = now + TIMING.distressCooldown;
      this.set_("monitoring");
    }

    endSos(now) {
      if (this.state === "unsafe") this.safe_(now);
    }

    tick(now) {
      if (this.state === "listening" && now >= this.deadline) this.ask_();
      else if (this.state === "asking" && this.deadline !== null && now >= this.deadline) this.sos_("no reply");
      else if (this.state === "countdown" && now >= this.deadline) this.sos_("distress word");
      else if (this.state === "safe" && now >= this.cooldownUntil) this.set_("monitoring");
    }

    command_(name, now) {
      if (name === "stopProtecting") {
        if (this.state === "idle") return this.emit("note", "Not protecting");
        this.stopPendingUntil = now + TIMING.stopConfirm;
        this.emit("speak", "Stop protecting? Say yes to confirm.");
      } else if (name === "status") {
        this.emit("speak", this.state === "idle" ? "Not protecting." : "Protecting. Voice triggers are on.");
      } else if (name === "dim") {
        if (this.state === "idle") return this.emit("note", "Start protecting first");
        this.emit("dim", true);
        this.emit("speak", "Screen dimmed");
      } else if (name === "brighten") {
        this.emit("dim", false);
        this.emit("speak", "Screen bright");
      } else if (name === "callEmergency") {
        this.emit("speak", "Calling 112");
        this.emit("note", "The iPhone app opens the 112 call here. This demo never places a call.");
      }
    }

    // speaking: the demo's own voice is playing, so distress words and commands are ignored.
    hear(text, now, options) {
      const final = !options || options.final !== false;
      const speaking = Boolean(options && options.speaking);
      const handled = this.utteranceHandled;
      if (final) this.utteranceHandled = false;
      if (handled) return { rule: "already handled" };

      const result = this.interpret_(text, now, final, speaking);
      if (!final && result.rule !== "none") this.utteranceHandled = true;
      return result;
    }

    interpret_(text, now, final, speaking) {
      const code = matchCode(text);
      if (code && this.state !== "idle") {
        this.reply(code, now);
        return { rule: code === "safe" ? "safe code phrase" : "danger code phrase" };
      }
      if (speaking) return { rule: "none" };
      if (final && this.stopPendingUntil !== null && now <= this.stopPendingUntil && !parseCommand(text)) {
        const heard = words(text);
        if (heard.some((w) => NO_WORDS.includes(w))) {
          this.stopPendingUntil = null;
          this.emit("note", "Still protecting");
          return { rule: "stop declined" };
        }
        if (heard.some((w) => YES_WORDS.includes(w))) {
          this.stop();
          this.emit("note", "Protection stopped");
          return { rule: "stop confirmed" };
        }
      }
      const command = parseCommand(text);
      if (command) {
        if (!final || this.state === "listening") return { rule: "none" };
        this.command_(command, now);
        return { rule: "voice command" };
      }
      const word = matchDistress(text);
      if (word) {
        if (this.state === "idle") this.start();
        if (this.distress(now)) return { rule: "distress word", word };
      }
      if (final) {
        const found = matchSpeech(text);
        // A cancelled countdown keeps calls for help quiet for a few seconds, whichever list heard them.
        if (found && found.category === "distress" && now < this.distressIgnoredUntil) return { rule: "none" };
        return this.concern_(found, now, "phrase list");
      }
      return { rule: "none" };
    }

    // Muse's verdict on the recent conversation, mapped to a strength exactly as the app does.
    judged(verdict, now) {
      if (!verdict || verdict.muse !== "ok") return { rule: "none" };
      const severity = MUSE_SEVERITY[verdict.severity] || 0;
      const category = (verdict.categories || []).find((c) => SPEECH_LABELS[c]) || "abuse";
      const result = this.concern_({ category, severity, label: SPEECH_LABELS[category] }, now, "Muse");
      result.reason = verdict.reason;
      return result;
    }

    // Like the app: a warning from strength 0.45; from 0.7 a short listening window, then the spoken
    // "Are you safe?", and no reply within 10 seconds starts the SOS.
    concern_(found, now, source) {
      if (!found || found.severity < SPEECH.flagSeverity) return { rule: "none" };
      const result = { rule: "hostile speech", source, label: found.label, category: found.category, severity: found.severity, asks: false };
      if (this.state === "idle") return result;
      this.emit("flag", result);
      if (found.severity >= SPEECH.askSeverity && this.state === "monitoring") {
        this.sense(now);
        result.asks = true;
      }
      return result;
    }
  }

  return {
    TIMING, DISTRESS_WORDS, SAFE_PHRASES, UNSAFE_PHRASES, COMMANDS,
    SPEECH_PATTERNS, BENIGN_PHRASES, NEGATION_PHRASES, SPEECH, MUSE_SEVERITY,
    words, fuzzyKey, matchDistress, matchCode, parseCommand, matchSpeech, Session,
  };
});
