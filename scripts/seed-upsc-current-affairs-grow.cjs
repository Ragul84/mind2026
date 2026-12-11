/**
 * Grow UPSC/TNPSC Current Affairs Redis pools (extra push toward ~100+).
 * Keys: quiz:subject:current_affairs:tnpsc:{topic}
 * Uses Upstash REST pipeline RPUSH (batch), not /rpush path.
 *
 * Run on Windows Mindwhite machine:
 *   node C:\\Users\\ragul\\agent-tools\\mindwhite-audit\\seed-upsc-current-affairs-grow.cjs
 *   (or from copied path under /workspace after CopyFromBox)
 */
'use strict';
const fs = require('fs');
const path = require('path');

function loadEnv() {
  const env = {};
  const p = 'C:/mindwhite/.env';
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m) env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, '');
  }
  return env;
}

function dedupe(items) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const n = String(item.question_text || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    if (!n || seen.has(n)) continue;
    seen.add(n);
    out.push(item);
  }
  return out;
}

const PACKS = {
  "national-events": [
    {
      "question_text": "The Bharatiya Sakshya Adhiniyam, 2023 replaces which colonial-era law?",
      "options": [
        "Indian Evidence Act, 1872",
        "Indian Penal Code, 1860",
        "CrPC, 1973",
        "Police Act, 1861"
      ],
      "correct_answer": 0,
      "explanation": "Bharatiya Sakshya Adhiniyam replaces the Indian Evidence Act, 1872 as part of the new criminal law codes.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's G20 presidency theme in 2023 was:",
      "options": [
        "One Earth · One Family · One Future",
        "Vasudhaiva Kutumbakam only as logo without theme",
        "Digital India First",
        "Global South Alone"
      ],
      "correct_answer": 0,
      "explanation": "India's G20 theme was \"Vasudhaiva Kutumbakam: One Earth · One Family · One Future\".",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The National Medical Commission replaced which earlier body?",
      "options": [
        "Medical Council of India",
        "AIIMS Board",
        "UGC",
        "ICMR"
      ],
      "correct_answer": 0,
      "explanation": "The National Medical Commission replaced the Medical Council of India under the NMC Act, 2019.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PM Surya Ghar: Muft Bijli Yojana primarily promotes:",
      "options": [
        "Rooftop solar for households",
        "Coal plant expansion",
        "Nuclear fuel imports",
        "Diesel gensets"
      ],
      "correct_answer": 0,
      "explanation": "The scheme supports rooftop solar installations for residential consumers.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Criminal Tribes Act repeal debates and recent criminal law reforms are often linked in CA to modernisation of:",
      "options": [
        "Policing and justice delivery framework",
        "Agricultural subsidies only",
        "SEBI listing rules",
        "Airport tariffs"
      ],
      "correct_answer": 0,
      "explanation": "New codes (BNS/BNSS/BSA) modernise India's criminal justice framework.",
      "difficulty": "hard",
      "exam_types": [
        "upsc",
        "tnpsc"
      ]
    },
    {
      "question_text": "India's first National Logistics Policy was launched in:",
      "options": [
        "2022",
        "2019",
        "2020",
        "2024"
      ],
      "correct_answer": 0,
      "explanation": "The National Logistics Policy was launched in September 2022.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The term \"Amrit Sarovar\" mission relates to:",
      "options": [
        "Constructing/rejuvenating water bodies",
        "Building airports",
        "Space debris removal",
        "Bank recapitalisation"
      ],
      "correct_answer": 0,
      "explanation": "Mission Amrit Sarovar aims to develop/rejuvenate water bodies across districts.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which Act governs digital personal data protection in India as of 2023?",
      "options": [
        "Digital Personal Data Protection Act, 2023",
        "IT Act only",
        "RTI Act",
        "Aadhaar Act alone"
      ],
      "correct_answer": 0,
      "explanation": "DPDP Act, 2023 is India's dedicated personal data protection law.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The National Education Policy 2020 proposes restructuring school education into stages of:",
      "options": [
        "5+3+3+4",
        "10+2 only",
        "6+4+2",
        "8+4"
      ],
      "correct_answer": 0,
      "explanation": "NEP 2020 proposes a 5+3+3+4 curricular structure replacing 10+2.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's \"Semicon India\" programme is administered with focus under which mission framework?",
      "options": [
        "India Semiconductor Mission",
        "ISRO Space Mission",
        "NITI Aayog Startup Mission",
        "DRDO Chip Mission"
      ],
      "correct_answer": 0,
      "explanation": "India Semiconductor Mission drives Semicon India incentives for fabs/OSAT.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Women's Reservation Act (Nari Shakti Vandan Adhiniyam) was passed by Parliament in:",
      "options": [
        "2023",
        "2019",
        "2021",
        "2024"
      ],
      "correct_answer": 0,
      "explanation": "It was enacted in 2023; implementation is linked to delimitation after census.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PM Gati Shakti integrates planning of:",
      "options": [
        "Multi-modal infrastructure projects",
        "Only rural roads",
        "Only ports",
        "Only telecom spectrum"
      ],
      "correct_answer": 0,
      "explanation": "PM Gati Shakti is a National Master Plan for multi-modal connectivity.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Unified Payments Interface (UPI) is operated by:",
      "options": [
        "NPCI",
        "RBI directly as app",
        "SEBI",
        "IRDAI"
      ],
      "correct_answer": 0,
      "explanation": "UPI is built and operated by the National Payments Corporation of India (NPCI).",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's first indigenous aircraft carrier INS Vikrant was built primarily at:",
      "options": [
        "Cochin Shipyard",
        "Mazagon Dock Mumbai only",
        "GRSE Kolkata only",
        "Visakhapatnam Port Trust"
      ],
      "correct_answer": 0,
      "explanation": "INS Vikrant was constructed at Cochin Shipyard Limited.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Anusandhan National Research Foundation Act aims to:",
      "options": [
        "Fund and promote research and innovation",
        "Replace UGC for colleges only",
        "Privatise IITs",
        "Regulate cricket boards"
      ],
      "correct_answer": 0,
      "explanation": "ANRF provides a national framework to fund research across disciplines.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "BharatNet project primarily aims to:",
      "options": [
        "Provide broadband connectivity to Gram Panchayats",
        "Build bullet trains",
        "Launch satellites",
        "Subsidise LPG"
      ],
      "correct_answer": 0,
      "explanation": "BharatNet is India's rural broadband connectivity programme for Gram Panchayats.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The National Green Tribunal (NGT) deals with:",
      "options": [
        "Environmental protection cases",
        "Income tax appeals",
        "Election disputes",
        "Patent grants"
      ],
      "correct_answer": 0,
      "explanation": "NGT adjudicates environmental matters under specialised legislation.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's \"Viksit Bharat\" slogan in recent policy discourse targets development vision towards:",
      "options": [
        "2047",
        "2030 only",
        "2050 only",
        "2025"
      ],
      "correct_answer": 0,
      "explanation": "Viksit Bharat @2047 outlines the vision for a developed India by 2047.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Places of Worship Act, 1991 freezes the religious character of places of worship as of which date?",
      "options": [
        "15 August 1947",
        "26 January 1950",
        "1 January 1991",
        "15 August 1949"
      ],
      "correct_answer": 0,
      "explanation": "The Act freezes the religious character as it existed on 15 August 1947.",
      "difficulty": "hard",
      "exam_types": [
        "upsc",
        "tnpsc"
      ]
    },
    {
      "question_text": "Mission LiFE (Lifestyle for Environment) was popularised globally during India's:",
      "options": [
        "G20 presidency",
        "BRICS founding",
        "UN creation",
        "NAM summit 1961"
      ],
      "correct_answer": 0,
      "explanation": "Mission LiFE was a key India-led initiative highlighted around G20.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    }
  ],
  "tn-events": [
    {
      "question_text": "Who is the Chief Minister of Tamil Nadu as of 2024–2026?",
      "options": [
        "M. K. Stalin",
        "Edappadi K. Palaniswami",
        "O. Panneerselvam",
        "K. Anbazhagan"
      ],
      "correct_answer": 0,
      "explanation": "M. K. Stalin of the DMK has been Chief Minister of Tamil Nadu since May 2021.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Tamil Nadu's flagship breakfast scheme in government schools was launched under CM:",
      "options": [
        "M. K. Stalin",
        "J. Jayalalithaa",
        "M. Karunanidhi",
        "C. N. Annadurai"
      ],
      "correct_answer": 0,
      "explanation": "The free breakfast scheme for primary school students was launched by the DMK government under CM Stalin.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Kalaignar Magalir Urimai Thogai scheme provides monthly assistance primarily to:",
      "options": [
        "Eligible women heads of households",
        "Only college students",
        "Only farmers with 5+ acres",
        "Only government employees"
      ],
      "correct_answer": 0,
      "explanation": "It is a women's basic income / rights grant scheme of the Tamil Nadu government.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Chennai Metro Rail Phase-2 expansion primarily aims to:",
      "options": [
        "Extend metro corridors across Greater Chennai",
        "Replace all buses with trams",
        "Build only airport runways",
        "Privatise suburban rail entirely"
      ],
      "correct_answer": 0,
      "explanation": "Phase-2 expands Chennai Metro connectivity across key corridors in the city region.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The iconic Shore Temple is located at:",
      "options": [
        "Mamallapuram (Mahabalipuram)",
        "Madurai",
        "Thanjavur",
        "Kanchipuram"
      ],
      "correct_answer": 0,
      "explanation": "The Shore Temple is a UNESCO World Heritage site at Mamallapuram, Tamil Nadu.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which Tamil Nadu city is famous for the Meenakshi Amman Temple?",
      "options": [
        "Madurai",
        "Chennai",
        "Coimbatore",
        "Salem"
      ],
      "correct_answer": 0,
      "explanation": "Meenakshi Amman Temple is in Madurai, a major cultural and pilgrimage centre.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Brihadeeswarar Temple (Big Temple) at Thanjavur was built by:",
      "options": [
        "Raja Raja Chola I",
        "Rajendra Chola II only",
        "Pallava Narasimhavarman",
        "Krishnadevaraya"
      ],
      "correct_answer": 0,
      "explanation": "The Brihadeeswarar Temple was built by Chola emperor Raja Raja I around 1010 CE.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Tamil Nadu ranks among India's top states in which industrial strength?",
      "options": [
        "Automobile and auto-component manufacturing",
        "Crude oil production only",
        "Diamond mining only",
        "Tea plantations only"
      ],
      "correct_answer": 0,
      "explanation": "TN is a major automobile hub (Chennai–Sriperumbudur–Oragadam belt).",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Nilgiri Mountain Railway is a:",
      "options": [
        "UNESCO World Heritage railway",
        "Bullet train corridor",
        "Metro line in Chennai",
        "Freight-only private track"
      ],
      "correct_answer": 0,
      "explanation": "The Nilgiri Mountain Railway is part of India's Mountain Railways UNESCO listing.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which river is most closely associated with the Cauvery water dispute involving Tamil Nadu?",
      "options": [
        "Cauvery (Kaveri)",
        "Godavari",
        "Narmada",
        "Yamuna"
      ],
      "correct_answer": 0,
      "explanation": "The Cauvery dispute involves sharing of Kaveri waters among basin states including Tamil Nadu.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Tamil Nadu's capital city is:",
      "options": [
        "Chennai",
        "Madurai",
        "Coimbatore",
        "Tiruchirappalli"
      ],
      "correct_answer": 0,
      "explanation": "Chennai (formerly Madras) is the capital of Tamil Nadu.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Marina Beach in Chennai is known as one of the:",
      "options": [
        "Longest urban beaches in India",
        "Highest mountain beaches",
        "Only private beaches",
        "Landlocked salt flats"
      ],
      "correct_answer": 0,
      "explanation": "Marina Beach is among the longest urban beaches in the country.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which Tamil Nadu port is among India's major ports on the east coast?",
      "options": [
        "Chennai Port / Kamarajar (Ennore) Port region",
        "Kandla",
        "Mormugao",
        "Paradip only as TN port"
      ],
      "correct_answer": 0,
      "explanation": "Chennai and nearby Kamarajar (Ennore) are major port facilities serving TN.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Coimbatore is often called the \"Manchester of South India\" due to:",
      "options": [
        "Textile and engineering industries",
        "Only IT parks",
        "Only fisheries",
        "Only film studios"
      ],
      "correct_answer": 0,
      "explanation": "Coimbatore has a strong textile and engineering industrial base.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The annual Jallikattu sport, subject of legal and cultural debates, is associated with:",
      "options": [
        "Tamil Nadu Pongal festivities",
        "Onam in Kerala only",
        "Bihu in Assam",
        "Navratri in Gujarat"
      ],
      "correct_answer": 0,
      "explanation": "Jallikattu is a traditional bull-taming event linked to Pongal in Tamil Nadu.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Tamil Nadu's Illam Thedi Kalvi scheme focuses on:",
      "options": [
        "Doorstep education / learning recovery for children",
        "Only higher education loans",
        "Only skill visas abroad",
        "Only temple renovations"
      ],
      "correct_answer": 0,
      "explanation": "Illam Thedi Kalvi was a volunteer-based education outreach after COVID learning loss.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which city hosts the famous Kapaleeshwarar Temple?",
      "options": [
        "Chennai (Mylapore)",
        "Madurai",
        "Rameswaram",
        "Kumbakonam"
      ],
      "correct_answer": 0,
      "explanation": "Kapaleeshwarar Temple is in Mylapore, Chennai.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Statue of Equality debates in CA sometimes confuse with TN's giant statue at:",
      "options": [
        "Thiruvalluvar Statue, Kanyakumari",
        "India Gate, Delhi",
        "Gateway of India, Mumbai",
        "Charminar, Hyderabad"
      ],
      "correct_answer": 0,
      "explanation": "The Thiruvalluvar Statue at Kanyakumari is an iconic Tamil Nadu landmark.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Tamil Nadu shares a land border with which of the following?",
      "options": [
        "Kerala, Karnataka, Andhra Pradesh",
        "Odisha, West Bengal, Bihar",
        "Gujarat, Rajasthan, Punjab",
        "Assam, Meghalaya, Manipur"
      ],
      "correct_answer": 0,
      "explanation": "TN borders Kerala, Karnataka, Andhra Pradesh, and the Bay of Bengal; Puducherry enclaves too.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Mullaperiyar Dam dispute involves Tamil Nadu and:",
      "options": [
        "Kerala",
        "Karnataka",
        "Andhra Pradesh",
        "Puducherry"
      ],
      "correct_answer": 0,
      "explanation": "Mullaperiyar involves water and safety concerns between Kerala and Tamil Nadu.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which TN city is a major hub for hosiery and knitwear exports?",
      "options": [
        "Tiruppur",
        "Ooty",
        "Kodaikanal",
        "Yercaud"
      ],
      "correct_answer": 0,
      "explanation": "Tiruppur is India's major knitwear/hosiery export cluster.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Rameswaram is significant in TN heritage as:",
      "options": [
        "A major pilgrimage island town linked to Ramanathaswamy Temple",
        "Only a coal mining town",
        "Only an IT SEZ",
        "Capital of Chera empire only"
      ],
      "correct_answer": 0,
      "explanation": "Rameswaram's Ramanathaswamy Temple is a key Hindu pilgrimage site.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Chennai Super Kings franchise is associated with which sport?",
      "options": [
        "Cricket (IPL)",
        "Hockey only",
        "Kabaddi only",
        "Football ISL only"
      ],
      "correct_answer": 0,
      "explanation": "Chennai Super Kings is a prominent IPL cricket franchise.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Tamil Nadu's official language is:",
      "options": [
        "Tamil",
        "Telugu",
        "Kannada",
        "Malayalam"
      ],
      "correct_answer": 0,
      "explanation": "Tamil is the official language of Tamil Nadu and a classical language of India.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which sanctuary in Tamil Nadu is famous for lions in a safari park setting near Chennai?",
      "options": [
        "Vandalur / Arignar Anna Zoological Park region context; also Guindy NP in city",
        "Gir National Park",
        "Kaziranga",
        "Sundarbans"
      ],
      "correct_answer": 0,
      "explanation": "Near Chennai, Vandalur Zoo is a major zoological park; Guindy National Park lies within the city. (Gir is in Gujarat.)",
      "difficulty": "hard",
      "exam_types": [
        "upsc",
        "tnpsc"
      ]
    },
    {
      "question_text": "The Kallanai (Grand Anicut) on the Cauvery is historically associated with:",
      "options": [
        "Karikala Chola",
        "Ashoka",
        "Akbar",
        "Tipu Sultan only"
      ],
      "correct_answer": 0,
      "explanation": "Kallanai is traditionally attributed to Chola king Karikala; still functional near Tiruchirappalli.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which TN district is renowned for the hill station Udhagamandalam (Ooty)?",
      "options": [
        "The Nilgiris",
        "Ramanathapuram",
        "Nagapattinam",
        "Thoothukudi"
      ],
      "correct_answer": 0,
      "explanation": "Ooty is in the Nilgiris district of Tamil Nadu.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Tamil Nadu's SIPCOT and SIDCO primarily support:",
      "options": [
        "Industrial estates and MSME industrial infrastructure",
        "Only temple trusts",
        "Only film censorship",
        "Only fisheries licensing"
      ],
      "correct_answer": 0,
      "explanation": "SIPCOT/SIDCO develop industrial parks and support industries in TN.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The famous Natyanjali dance festival is associated with which TN temple town?",
      "options": [
        "Chidambaram",
        "Ooty",
        "Hosur",
        "Neyveli"
      ],
      "correct_answer": 0,
      "explanation": "Natyanjali is celebrated at Chidambaram around the Nataraja temple.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Thoothukudi (Tuticorin) is important for TN's economy due to:",
      "options": [
        "Port, salt, and industrial activity",
        "Only Himalayan tourism",
        "Only diamond mines",
        "Only software parks historically"
      ],
      "correct_answer": 0,
      "explanation": "Thoothukudi is a major port city with salt pans and industries.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which wildlife sanctuary/national park in TN is known for Nilgiri tahr conservation landscapes?",
      "options": [
        "Mukurthi / Nilgiri Biosphere related areas",
        "Ranthambore",
        "Jim Corbett",
        "Kanha"
      ],
      "correct_answer": 0,
      "explanation": "Nilgiri tahr habitats include Mukurthi NP and Nilgiri Biosphere landscapes.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Dravidian model of governance discourse in recent TN politics emphasises:",
      "options": [
        "Social justice, welfare schemes, and industrial growth",
        "Only monarchy revival",
        "Only religious theocracy",
        "Only centralisation of all taxes to Centre"
      ],
      "correct_answer": 0,
      "explanation": "TN's \"Dravidian model\" narrative highlights welfare plus industrial development.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc"
      ]
    },
    {
      "question_text": "Which airport serves as Tamil Nadu's busiest international gateway?",
      "options": [
        "Chennai International Airport",
        "Coimbatore only",
        "Madurai only",
        "Tuticorin only"
      ],
      "correct_answer": 0,
      "explanation": "Chennai International Airport is TN's primary international hub.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Kanchipuram is historically famous for:",
      "options": [
        "Silk sarees and temples (city of thousand temples)",
        "Only shipbuilding",
        "Only tea estates",
        "Only coalfields"
      ],
      "correct_answer": 0,
      "explanation": "Kanchipuram is renowned for silk weaving and numerous temples.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Vaigai river is closely associated with which major TN city?",
      "options": [
        "Madurai",
        "Chennai",
        "Coimbatore",
        "Vellore"
      ],
      "correct_answer": 0,
      "explanation": "The Vaigai flows through the Madurai region.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Neyveli is known in TN for:",
      "options": [
        "Lignite mining and thermal power (NLC)",
        "Only diamond polishing",
        "Only film studios",
        "Only spice auctions"
      ],
      "correct_answer": 0,
      "explanation": "NLC India at Neyveli is a major lignite and power complex.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which TN city is a major educational and manufacturing hub known as \"Textile city\" and pump industry centre?",
      "options": [
        "Coimbatore",
        "Rameswaram",
        "Nagapattinam",
        "Pamban"
      ],
      "correct_answer": 0,
      "explanation": "Coimbatore is a major education, textile, and engineering centre.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Pamban Bridge connects the Indian mainland to:",
      "options": [
        "Rameswaram Island",
        "Sri Lanka directly by road",
        "Andaman Islands",
        "Lakshadweep"
      ],
      "correct_answer": 0,
      "explanation": "Pamban Bridge links Rameswaram to mainland Tamil Nadu.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Tamil Nadu's Kudankulam Nuclear Power Plant is located in which district region?",
      "options": [
        "Tirunelveli district (coastal south TN)",
        "Nilgiris",
        "Chennai city centre",
        "Salem hills"
      ],
      "correct_answer": 0,
      "explanation": "Kudankulam NPP is in Tirunelveli district on the southern coast.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which classical dance form originated in Tamil Nadu?",
      "options": [
        "Bharatanatyam",
        "Kathak",
        "Manipuri",
        "Odissi"
      ],
      "correct_answer": 0,
      "explanation": "Bharatanatyam has its roots in Tamil Nadu's temple and classical traditions.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Chennai Book Fair is typically organised by:",
      "options": [
        "Booksellers and Publishers Association of South India (BAPASI)",
        "Only UNESCO Paris",
        "Only World Bank",
        "Only ISRO"
      ],
      "correct_answer": 0,
      "explanation": "Chennai Book Fair is a major annual literary event associated with BAPASI.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Arignar Anna Zoological Park (Vandalur Zoo) is located near:",
      "options": [
        "Chennai",
        "Madurai",
        "Coimbatore",
        "Rameswaram"
      ],
      "correct_answer": 0,
      "explanation": "Vandalur Zoo is one of South Asia's largest zoos, near Chennai.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Guindy National Park is unique because it is located in:",
      "options": [
        "Chennai city",
        "Only the Himalayas",
        "Only Andaman capital",
        "Only Thar Desert"
      ],
      "correct_answer": 0,
      "explanation": "Guindy National Park lies within Chennai urban area.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    }
  ],
  "international": [
    {
      "question_text": "QUAD is a strategic grouping of:",
      "options": [
        "India, USA, Japan, Australia",
        "India, China, Russia, Brazil",
        "India, Pakistan, China, Russia",
        "UK, France, Germany, Italy"
      ],
      "correct_answer": 0,
      "explanation": "The Quad comprises India, the United States, Japan and Australia.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "BRICS originally included Brazil, Russia, India, China and:",
      "options": [
        "South Africa",
        "Saudi Arabia only from start",
        "Argentina from founding",
        "Indonesia from founding"
      ],
      "correct_answer": 0,
      "explanation": "South Africa joined to form BRICS; membership has since expanded further.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The United Nations headquarters is located in:",
      "options": [
        "New York, USA",
        "Geneva only as sole HQ",
        "Paris",
        "Nairobi only"
      ],
      "correct_answer": 0,
      "explanation": "The UN Headquarters is in New York City; other offices exist worldwide.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "IMF's primary role includes:",
      "options": [
        "Monetary cooperation and financial stability support",
        "Running Olympic Games",
        "Issuing tourist visas",
        "Regulating global cricket"
      ],
      "correct_answer": 0,
      "explanation": "The IMF promotes international monetary cooperation and provides financial assistance.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The World Bank Group primarily focuses on:",
      "options": [
        "Development finance and poverty reduction",
        "Global football governance",
        "Space launch licensing",
        "Patent examination only"
      ],
      "correct_answer": 0,
      "explanation": "The World Bank provides loans and assistance for development projects.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "COP summits under the UNFCCC deal with:",
      "options": [
        "Climate change negotiations",
        "Olympic host selection",
        "WTO tariff schedules only",
        "WHO pandemic naming only"
      ],
      "correct_answer": 0,
      "explanation": "COP is the Conference of the Parties to the UN Framework Convention on Climate Change.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's neighbour with which the Indus Waters Treaty was signed is:",
      "options": [
        "Pakistan",
        "Bangladesh",
        "Myanmar",
        "Bhutan"
      ],
      "correct_answer": 0,
      "explanation": "The Indus Waters Treaty (1960) is between India and Pakistan.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Russia–Ukraine conflict that escalated in 2022 significantly impacted global:",
      "options": [
        "Energy and food prices / geopolitics",
        "Only Antarctic tourism",
        "Only Pacific coral farming",
        "Only Caribbean cricket"
      ],
      "correct_answer": 0,
      "explanation": "The war disrupted energy and grain markets and reshaped geopolitics.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "ASEAN is a regional organisation of countries in:",
      "options": [
        "Southeast Asia",
        "South America",
        "Central Asia only",
        "Nordic Europe"
      ],
      "correct_answer": 0,
      "explanation": "ASEAN is the Association of Southeast Asian Nations.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The International Court of Justice (ICJ) is the principal judicial organ of the:",
      "options": [
        "United Nations",
        "WTO",
        "NATO",
        "Olympic Committee"
      ],
      "correct_answer": 0,
      "explanation": "The ICJ is the UN's principal judicial organ, seated at The Hague.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which country hosted COP28 in 2023?",
      "options": [
        "United Arab Emirates (Dubai)",
        "India",
        "Brazil",
        "Australia"
      ],
      "correct_answer": 0,
      "explanation": "COP28 was held in Dubai, UAE in 2023.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's \"Neighbourhood First\" policy prioritises relations with:",
      "options": [
        "Immediate South Asian neighbours",
        "Only Latin America",
        "Only Arctic Council states",
        "Only EU microstates"
      ],
      "correct_answer": 0,
      "explanation": "Neighbourhood First focuses on engaging India's immediate neighbours.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The African Union's headquarters is in:",
      "options": [
        "Addis Ababa, Ethiopia",
        "Cairo only",
        "Nairobi only",
        "Johannesburg only"
      ],
      "correct_answer": 0,
      "explanation": "The AU is headquartered in Addis Ababa.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "WTO stands for:",
      "options": [
        "World Trade Organization",
        "World Tourism Office",
        "World Technology Organisation",
        "Water Treaty Organisation"
      ],
      "correct_answer": 0,
      "explanation": "WTO is the World Trade Organization dealing with global trade rules.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The G7 is a group of:",
      "options": [
        "Advanced economies' leaders forum",
        "Least developed countries only",
        "Only oil exporters",
        "Only island nations"
      ],
      "correct_answer": 0,
      "explanation": "G7 includes major advanced economies; EU also participates in parts.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    }
  ],
  "awards-honours": [
    {
      "question_text": "Bharat Ratna is India's:",
      "options": [
        "Highest civilian award",
        "Highest gallantry award",
        "Highest sports award",
        "Highest literary award only"
      ],
      "correct_answer": 0,
      "explanation": "Bharat Ratna is the highest civilian honour of India.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "In 2024, Bharat Ratna was conferred on leaders including:",
      "options": [
        "Karpoori Thakur, LK Advani, PV Narasimha Rao, Chaudhary Charan Singh, MS Swaminathan",
        "Only foreign heads of state",
        "Only sitting judges exclusive",
        "Only Olympic athletes exclusive"
      ],
      "correct_answer": 0,
      "explanation": "Multiple Bharat Ratnas were announced in 2024 spanning politics and science/agriculture.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Padma Awards are announced typically on the eve of:",
      "options": [
        "Republic Day",
        "Independence Day only",
        "Gandhi Jayanti only",
        "Children's Day only"
      ],
      "correct_answer": 0,
      "explanation": "Padma Awards are generally announced on the eve of Republic Day.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Nobel Prize in Economics is formally known as a prize in memory of:",
      "options": [
        "Alfred Nobel (Sveriges Riksbank prize in economic sciences)",
        "Only Adam Smith medal of WTO",
        "Only RBI Governor award",
        "Only World Bank staff prize"
      ],
      "correct_answer": 0,
      "explanation": "The economics prize is the Sveriges Riksbank Prize in Economic Sciences in Memory of Alfred Nobel.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Abhijit Banerjee won the Nobel Prize in Economic Sciences for work on:",
      "options": [
        "Global poverty alleviation approaches",
        "Only cricket analytics",
        "Only space propulsion",
        "Only semiconductor physics"
      ],
      "correct_answer": 0,
      "explanation": "Banerjee, Duflo and Kremer won for experimental approach to alleviating global poverty.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Booker Prize is awarded for:",
      "options": [
        "Fiction writing in English (and related categories)",
        "Olympic athletics",
        "Gallantry in war",
        "Scientific patents"
      ],
      "correct_answer": 0,
      "explanation": "The Booker Prize recognises outstanding fiction.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Geetanjali Shree's \"Tomb of Sand\" gained global attention after winning:",
      "options": [
        "International Booker Prize",
        "Nobel Peace Prize",
        "Oscar Best Film",
        "Bharat Ratna"
      ],
      "correct_answer": 0,
      "explanation": "Tomb of Sand (Ret Samadhi) won the International Booker Prize 2022.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Oscars are officially the:",
      "options": [
        "Academy Awards",
        "Grammy Awards",
        "Emmy Awards",
        "Tony Awards"
      ],
      "correct_answer": 0,
      "explanation": "Academy Awards are popularly called the Oscars.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "SS Rajamouli's RRR won an Oscar for:",
      "options": [
        "Best Original Song (Naatu Naatu)",
        "Best Picture",
        "Best Director",
        "Best Animated Feature"
      ],
      "correct_answer": 0,
      "explanation": "Naatu Naatu from RRR won Best Original Song at the Oscars.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Param Vir Chakra is India's:",
      "options": [
        "Highest wartime gallantry award",
        "Highest civilian award",
        "Highest sports award",
        "Highest academic honour"
      ],
      "correct_answer": 0,
      "explanation": "PVC is the highest military decoration for wartime gallantry.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Ashoka Chakra is awarded for:",
      "options": [
        "Peacetime gallantry of highest order",
        "Best batting average",
        "Best film",
        "Literary lifetime"
      ],
      "correct_answer": 0,
      "explanation": "Ashoka Chakra is the highest peacetime gallantry award.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Jnanpith Award recognises contribution to:",
      "options": [
        "Indian literature",
        "Sports coaching only",
        "Military strategy only",
        "Space science only"
      ],
      "correct_answer": 0,
      "explanation": "Jnanpith is India's highest literary honour.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Ramon Magsaysay Award is often called Asia's:",
      "options": [
        "Nobel equivalent in public service spheres (popular description)",
        "Only sports MVP",
        "Only Oscar for Asia",
        "Only Booker for Asia exclusive"
      ],
      "correct_answer": 0,
      "explanation": "Ramon Magsaysay Award recognises outstanding service in Asia.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Major Dhyan Chand Khel Ratna Award is given for:",
      "options": [
        "Spectacular sporting performance over a period",
        "Only one school match",
        "Only literary criticism",
        "Only civilian bravery exclusive"
      ],
      "correct_answer": 0,
      "explanation": "It is India's highest sporting honour.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Dadasaheb Phalke Award is for lifetime contribution to:",
      "options": [
        "Indian cinema",
        "Indian cricket only",
        "Indian space only",
        "Indian classical music only exclusive"
      ],
      "correct_answer": 0,
      "explanation": "Dadasaheb Phalke Award is cinema's highest lifetime honour in India.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Who among the following received the Nobel Peace Prize for Malala Fund work?",
      "options": [
        "Malala Yousafzai",
        "Mother Teresa only exclusive forever",
        "Kailash Satyarthi only as sole peace laureate ever",
        "AB de Villiers"
      ],
      "correct_answer": 0,
      "explanation": "Malala Yousafzai co-won Nobel Peace Prize 2014; Kailash Satyarthi also co-won that year.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Kailash Satyarthi received the Nobel Peace Prize for work against:",
      "options": [
        "Child labour and for children's rights",
        "Nuclear disarmament alone",
        "Climate modelling alone",
        "Olympic truce alone"
      ],
      "correct_answer": 0,
      "explanation": "Satyarthi was honoured for activism against child exploitation.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Gallantry awards on Independence Day/Republic Day include:",
      "options": [
        "Kirti Chakra, Shaurya Chakra among others",
        "Only Padma Shri",
        "Only Arjuna",
        "Only Booker"
      ],
      "correct_answer": 0,
      "explanation": "Peacetime gallantry awards include Ashoka Chakra, Kirti Chakra, Shaurya Chakra.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Fields Medal is often described as the highest honour in:",
      "options": [
        "Mathematics",
        "Chemistry only",
        "Literature only",
        "Architecture only"
      ],
      "correct_answer": 0,
      "explanation": "Fields Medal is a premier award for mathematicians under 40.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Pritzker Prize is associated with:",
      "options": [
        "Architecture",
        "Athletics",
        "Cooking only",
        "Chess only"
      ],
      "correct_answer": 0,
      "explanation": "Pritzker is architecture's most prestigious prize.",
      "difficulty": "hard",
      "exam_types": [
        "upsc",
        "tnpsc"
      ]
    },
    {
      "question_text": "V. Muraleedharan / political Padma lists change yearly; Padma Vibhushan is:",
      "options": [
        "Second-highest civilian award after Bharat Ratna",
        "Highest gallantry award",
        "A sports award only",
        "A UN medal only"
      ],
      "correct_answer": 0,
      "explanation": "Order: Bharat Ratna, then Padma Vibhushan, Padma Bhushan, Padma Shri.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Sahitya Akademi Award is given for:",
      "options": [
        "Literary works in recognised Indian languages",
        "Only English Hollywood scripts",
        "Only Olympic commentary",
        "Only patent filings"
      ],
      "correct_answer": 0,
      "explanation": "Sahitya Akademi Awards honour literature across Indian languages.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Oscar-winning documentary \"The Elephant Whisperers\" is associated with:",
      "options": [
        "Indian filmmakers / Tamil Nadu elephant caregivers story",
        "Only Hollywood WWII films",
        "Only French New Wave",
        "Only Korean cinema exclusive"
      ],
      "correct_answer": 0,
      "explanation": "The Elephant Whisperers won Best Documentary Short at the Oscars.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Right Livelihood Award is sometimes called:",
      "options": [
        "Alternative Nobel Prize",
        "Alternative Oscar",
        "Alternative Arjuna",
        "Alternative PVC"
      ],
      "correct_answer": 0,
      "explanation": "Right Livelihood Award is popularly dubbed an Alternative Nobel.",
      "difficulty": "hard",
      "exam_types": [
        "upsc",
        "tnpsc"
      ]
    },
    {
      "question_text": "WHO's Director-General awards / public health honours often appear in CA; India's polio-free certification was a landmark of:",
      "options": [
        "Public health achievement",
        "Only sports coaching",
        "Only space docking",
        "Only Oscar campaigns"
      ],
      "correct_answer": 0,
      "explanation": "India was certified polio-free by WHO in 2014 after sustained campaigns.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Abel Prize is awarded in the field of:",
      "options": [
        "Mathematics",
        "Peace only",
        "Literature only",
        "Economics only"
      ],
      "correct_answer": 0,
      "explanation": "Abel Prize is a major international mathematics award.",
      "difficulty": "hard",
      "exam_types": [
        "upsc",
        "tnpsc"
      ]
    },
    {
      "question_text": "Lata Mangeshkar was honoured with Bharat Ratna for contribution to:",
      "options": [
        "Indian music / playback singing",
        "Only cricket",
        "Only physics",
        "Only politics exclusive"
      ],
      "correct_answer": 0,
      "explanation": "Lata Mangeshkar received Bharat Ratna in 2001 for her musical legacy.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Sachin Tendulkar received Bharat Ratna primarily for:",
      "options": [
        "Cricket excellence / public contribution in sport",
        "Only classical dance",
        "Only space research",
        "Only literature"
      ],
      "correct_answer": 0,
      "explanation": "Sachin Tendulkar was awarded Bharat Ratna in 2014.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    }
  ],
  "sports": [
    {
      "question_text": "Paris 2024 Olympics were hosted by which country?",
      "options": [
        "France",
        "USA",
        "Japan",
        "Australia"
      ],
      "correct_answer": 0,
      "explanation": "Paris, France hosted the 2024 Summer Olympics.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Neeraj Chopra won Olympic gold in Tokyo 2020 in which event?",
      "options": [
        "Javelin throw",
        "Shot put",
        "Discus",
        "Hammer throw"
      ],
      "correct_answer": 0,
      "explanation": "Neeraj Chopra won gold in javelin at Tokyo 2020 (held in 2021).",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "At Paris 2024, Neeraj Chopra won which medal in javelin?",
      "options": [
        "Silver",
        "Gold",
        "Bronze",
        "No medal"
      ],
      "correct_answer": 0,
      "explanation": "Neeraj Chopra won silver in javelin at Paris 2024; Pakistan's Arshad Nadeem took gold.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PV Sindhu is associated with which sport?",
      "options": [
        "Badminton",
        "Tennis",
        "Table tennis",
        "Squash"
      ],
      "correct_answer": 0,
      "explanation": "PV Sindhu is a two-time Olympic medallist badminton player.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's first individual Olympic gold medallist in athletics is:",
      "options": [
        "Neeraj Chopra",
        "Abhinav Bindra",
        "Milkha Singh",
        "PT Usha"
      ],
      "correct_answer": 0,
      "explanation": "Neeraj Chopra won India's first Olympic athletics gold (Tokyo 2020).",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Abhinav Bindra won Olympic gold (2008) in:",
      "options": [
        "Shooting (10m air rifle)",
        "Archery",
        "Wrestling",
        "Boxing"
      ],
      "correct_answer": 0,
      "explanation": "Abhinav Bindra won gold in 10m air rifle at Beijing 2008.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The 2023 Cricket World Cup was hosted by:",
      "options": [
        "India",
        "Australia",
        "England",
        "South Africa"
      ],
      "correct_answer": 0,
      "explanation": "ICC Men's Cricket World Cup 2023 was hosted by India.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Who won the ICC Men's Cricket World Cup 2023?",
      "options": [
        "Australia",
        "India",
        "England",
        "New Zealand"
      ],
      "correct_answer": 0,
      "explanation": "Australia defeated India in the 2023 final at Ahmedabad.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The 2024 ICC Men's T20 World Cup was won by:",
      "options": [
        "India",
        "South Africa",
        "England",
        "Australia"
      ],
      "correct_answer": 0,
      "explanation": "India won the 2024 T20 World Cup, defeating South Africa in the final.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Manu Bhaker won Olympic medals at Paris 2024 in:",
      "options": [
        "Shooting",
        "Boxing",
        "Wrestling",
        "Hockey"
      ],
      "correct_answer": 0,
      "explanation": "Manu Bhaker won two bronze medals in shooting at Paris 2024.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Lakshya Sen is an Indian player in:",
      "options": [
        "Badminton",
        "Tennis",
        "Golf",
        "Chess"
      ],
      "correct_answer": 0,
      "explanation": "Lakshya Sen is a top Indian badminton player; he reached the Paris 2024 bronze-medal match.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Mirabai Chanu is associated with:",
      "options": [
        "Weightlifting",
        "Gymnastics",
        "Swimming",
        "Rowing"
      ],
      "correct_answer": 0,
      "explanation": "Mirabai Chanu is an Olympic silver medallist weightlifter.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's men's hockey team won bronze at Tokyo 2020 under captain:",
      "options": [
        "Manpreet Singh (campaign era)",
        "Virat Kohli",
        "Neeraj Chopra",
        "Sachin Tendulkar"
      ],
      "correct_answer": 0,
      "explanation": "India won hockey bronze at Tokyo 2020; Manpreet Singh captained the side.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Asian Games 2023 were hosted by:",
      "options": [
        "China (Hangzhou)",
        "India",
        "Japan",
        "South Korea"
      ],
      "correct_answer": 0,
      "explanation": "Hangzhou, China hosted the 2022 Asian Games (held in 2023).",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India finished among the top nations at Hangzhou Asian Games 2023 with a record haul of:",
      "options": [
        "Over 100 medals",
        "Fewer than 10 medals",
        "Exactly 50 medals only",
        "No gold medals"
      ],
      "correct_answer": 0,
      "explanation": "India crossed 100 medals at Hangzhou 2023, its best Asian Games tally.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "D Gukesh became a World Chess Championship contender/champion associated with India; he is from:",
      "options": [
        "Chennai / Indian chess system",
        "Only Russian federation exclusive",
        "Only USCF birth",
        "Brazil"
      ],
      "correct_answer": 0,
      "explanation": "Gukesh Dommaraju is an Indian chess grandmaster from Chennai who rose to world title contention.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Viswanathan Anand is a legendary Indian player in:",
      "options": [
        "Chess",
        "Cricket",
        "Hockey",
        "Tennis"
      ],
      "correct_answer": 0,
      "explanation": "Viswanathan Anand is a five-time World Chess Champion.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The trophy for ICC Cricket World Cup winners is commonly called the:",
      "options": [
        "ICC Cricket World Cup Trophy",
        "Davis Cup",
        "Thomas Cup",
        "Webb Ellis Cup"
      ],
      "correct_answer": 0,
      "explanation": "The Webb Ellis Cup is rugby; Davis Cup tennis; Thomas Cup badminton.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Thomas Cup is associated with:",
      "options": [
        "Men's badminton teams",
        "Men's tennis",
        "Men's hockey",
        "Men's football"
      ],
      "correct_answer": 0,
      "explanation": "Thomas Cup is the men's world team badminton championship.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Uber Cup is for:",
      "options": [
        "Women's badminton teams",
        "Men's cricket",
        "Women's hockey only historically exclusive",
        "Formula 1"
      ],
      "correct_answer": 0,
      "explanation": "Uber Cup is the women's world team badminton championship.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Indian women's cricket team reached the ODI World Cup final most recently before 2025 campaigns in:",
      "options": [
        "2017 (and later campaigns)",
        "1950",
        "Never reached a final",
        "Only T20 finals ever"
      ],
      "correct_answer": 0,
      "explanation": "India women reached the 2017 ODI WC final; they remain a top side in global cricket.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The IPL is organised by:",
      "options": [
        "BCCI",
        "ICC only directly",
        "FIFA",
        "IOA only"
      ],
      "correct_answer": 0,
      "explanation": "The Indian Premier League is organised by the Board of Control for Cricket in India.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Chennai Super Kings play home IPL matches primarily at:",
      "options": [
        "MA Chidambaram Stadium, Chennai",
        "Wankhede only",
        "Eden Gardens only",
        "SCG Sydney"
      ],
      "correct_answer": 0,
      "explanation": "CSK's home ground is Chepauk (MA Chidambaram Stadium).",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Khelo India programme aims to:",
      "options": [
        "Promote sports at grassroots and school/college level",
        "Ban all professional leagues",
        "Replace Olympics",
        "Privatise SAI stadiums only"
      ],
      "correct_answer": 0,
      "explanation": "Khelo India strengthens grassroots sports development in India.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Sports Authority of India (SAI) primarily:",
      "options": [
        "Develops athletes and sports infrastructure",
        "Runs only IPL auctions",
        "Regulates SEBI listings",
        "Issues passports"
      ],
      "correct_answer": 0,
      "explanation": "SAI is the apex sports development body under the Government of India.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Arjuna Award is given for:",
      "options": [
        "Outstanding performance in sports",
        "Best film direction",
        "Gallantry in battle only",
        "Literary lifetime achievement only"
      ],
      "correct_answer": 0,
      "explanation": "Arjuna Awards recognise outstanding sporting performance.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Major Dhyan Chand Khel Ratna is India's:",
      "options": [
        "Highest sporting honour",
        "Highest civilian honour",
        "Highest gallantry award",
        "Highest literary award"
      ],
      "correct_answer": 0,
      "explanation": "Khel Ratna (Major Dhyan Chand Khel Ratna) is India's highest sporting award.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Dhyan Chand is legendary in which sport?",
      "options": [
        "Hockey",
        "Cricket",
        "Football",
        "Tennis"
      ],
      "correct_answer": 0,
      "explanation": "Major Dhyan Chand is India's most celebrated hockey legend.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's Olympic hockey gold streak in early Olympics ended after; modern bronze returns were at:",
      "options": [
        "Tokyo 2020 and Paris 2024 campaigns",
        "Only 1980 Moscow as last ever medal",
        "Never returned",
        "Only Winter Olympics"
      ],
      "correct_answer": 0,
      "explanation": "India won hockey bronze at Tokyo 2020 and again at Paris 2024.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "At Paris 2024, India's hockey men won:",
      "options": [
        "Bronze",
        "Gold",
        "Silver",
        "No medal"
      ],
      "correct_answer": 0,
      "explanation": "India defeated Spain for hockey bronze at Paris 2024.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Aman Sehrawat won a Paris 2024 Olympic bronze in:",
      "options": [
        "Wrestling",
        "Boxing",
        "Shooting",
        "Athletics"
      ],
      "correct_answer": 0,
      "explanation": "Aman Sehrawat won bronze in wrestling at Paris 2024.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Sarabjot Singh / shooting pairs at Paris 2024 contributed medals with Manu Bhaker in:",
      "options": [
        "Mixed / team shooting events context",
        "Marathon swimming",
        "Equestrian dressage",
        "Sport climbing only"
      ],
      "correct_answer": 0,
      "explanation": "Manu Bhaker and Sarabjot Singh won mixed team pistol bronze at Paris 2024.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Swapnil Kusale won Paris 2024 bronze in:",
      "options": [
        "Shooting (50m rifle 3 positions)",
        "Javelin",
        "Boxing",
        "Table tennis"
      ],
      "correct_answer": 0,
      "explanation": "Swapnil Kusale won bronze in 50m rifle 3 positions.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The FIFA World Cup 2022 was hosted by:",
      "options": [
        "Qatar",
        "India",
        "USA",
        "Germany"
      ],
      "correct_answer": 0,
      "explanation": "Qatar hosted the 2022 FIFA World Cup.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which Indian footballer captained the national team in recent years and played in Europe?",
      "options": [
        "Sunil Chhetri (captain icon); others abroad include Gurpreet etc.",
        "Virat Kohli",
        "MS Dhoni",
        "Neeraj Chopra"
      ],
      "correct_answer": 0,
      "explanation": "Sunil Chhetri is India's all-time top scorer and long-time captain.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Durand Cup is associated with:",
      "options": [
        "Football in India",
        "Cricket only",
        "Kabaddi only",
        "Chess only"
      ],
      "correct_answer": 0,
      "explanation": "Durand Cup is among the oldest football tournaments in India.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Pro Kabaddi League is a franchise league for:",
      "options": [
        "Kabaddi",
        "Kho-kho only",
        "Wrestling only",
        "Polo only"
      ],
      "correct_answer": 0,
      "explanation": "PKL popularised kabaddi as a professional franchise sport in India.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Saina Nehwal is an Olympic medallist in:",
      "options": [
        "Badminton",
        "Tennis",
        "Boxing",
        "Golf"
      ],
      "correct_answer": 0,
      "explanation": "Saina Nehwal won bronze in badminton at London 2012.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Mary Kom is associated with:",
      "options": [
        "Boxing",
        "Wrestling",
        "Weightlifting",
        "Archery"
      ],
      "correct_answer": 0,
      "explanation": "MC Mary Kom is a multiple world champion and Olympic bronze medallist boxer.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Davis Cup is an international competition in:",
      "options": [
        "Tennis",
        "Badminton",
        "Table tennis",
        "Squash"
      ],
      "correct_answer": 0,
      "explanation": "Davis Cup is the premier men's international team tennis event.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's Deepika Kumari is a leading athlete in:",
      "options": [
        "Archery",
        "Shooting",
        "Fencing",
        "Judo"
      ],
      "correct_answer": 0,
      "explanation": "Deepika Kumari is one of India's top recurve archers.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Commonwealth Games 2022 were held in:",
      "options": [
        "Birmingham, England",
        "Delhi",
        "Gold Coast only",
        "Glasgow only"
      ],
      "correct_answer": 0,
      "explanation": "Birmingham hosted the 2022 Commonwealth Games.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which Indian state is a traditional powerhouse in producing hockey talent historically?",
      "options": [
        "Punjab (also Haryana/Odisha modern hubs)",
        "Only Goa exclusively",
        "Only Sikkim",
        "Only Mizoram exclusively for hockey"
      ],
      "correct_answer": 0,
      "explanation": "Punjab has a rich hockey tradition; Odisha now hosts major hockey events.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Birsa Munda International Hockey Stadium associated events are linked with which state's hockey push?",
      "options": [
        "Odisha",
        "Rajasthan only",
        "Kerala only",
        "Meghalaya only"
      ],
      "correct_answer": 0,
      "explanation": "Odisha has heavily invested in hockey infrastructure and hosting.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The term \"Golden Ball\" at FIFA World Cup refers to:",
      "options": [
        "Best player award",
        "Best goalkeeper only",
        "Fair play only",
        "Host nation cup"
      ],
      "correct_answer": 0,
      "explanation": "The Golden Ball is awarded to the World Cup's best player.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Olympics are organised by the:",
      "options": [
        "International Olympic Committee (IOC)",
        "FIFA",
        "ICC",
        "BCCI"
      ],
      "correct_answer": 0,
      "explanation": "The IOC governs the Olympic Movement.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's Olympic contingent at Paris 2024 won a total medal count of:",
      "options": [
        "6 medals",
        "0 medals",
        "50 medals",
        "100 medals"
      ],
      "correct_answer": 0,
      "explanation": "India won 6 medals at Paris 2024 (1 silver, 5 bronze).",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Vinesh Phogat's Paris 2024 campaign drew major attention in:",
      "options": [
        "Wrestling (weight category drama)",
        "Swimming relay",
        "Dressage",
        "Trampoline"
      ],
      "correct_answer": 0,
      "explanation": "Vinesh Phogat reached the final but was disqualified for being overweight on weigh-in.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Table tennis stars Sharath Kamal and Manika Batra represent India in:",
      "options": [
        "Table tennis",
        "Lawn tennis",
        "Badminton",
        "Squash"
      ],
      "correct_answer": 0,
      "explanation": "They are leading Indian table tennis players.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Ranji Trophy is India's premier domestic competition in:",
      "options": [
        "First-class cricket",
        "Football",
        "Hockey",
        "Badminton"
      ],
      "correct_answer": 0,
      "explanation": "Ranji Trophy is the top domestic first-class cricket tournament.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which Indian city hosted the 2010 Commonwealth Games?",
      "options": [
        "New Delhi",
        "Mumbai",
        "Bengaluru",
        "Hyderabad"
      ],
      "correct_answer": 0,
      "explanation": "Delhi hosted the 2010 Commonwealth Games.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Formula 1's Indian Grand Prix historically was held at:",
      "options": [
        "Buddh International Circuit, Greater Noida",
        "Marina Beach circuit",
        "Rajpath",
        "Wankhede"
      ],
      "correct_answer": 0,
      "explanation": "F1 races in India were held at Buddh International Circuit.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "R Praggnanandhaa is a young Indian talent in:",
      "options": [
        "Chess",
        "Cricket",
        "Boxing",
        "Athletics"
      ],
      "correct_answer": 0,
      "explanation": "Praggnanandhaa is an Indian chess grandmaster and top contender.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The ICC Men's Champions Trophy 2025 was scheduled to be hosted by:",
      "options": [
        "Pakistan (with hybrid model discussions)",
        "Only Antarctica",
        "Only Brazil",
        "Only Russia"
      ],
      "correct_answer": 0,
      "explanation": "Pakistan was named host for Champions Trophy 2025 amid hybrid venue discussions.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which sport uses the term \"maiden over\"?",
      "options": [
        "Cricket",
        "Football",
        "Hockey",
        "Tennis"
      ],
      "correct_answer": 0,
      "explanation": "A maiden over in cricket is an over with no runs conceded.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Santosh Trophy is related to:",
      "options": [
        "Football (state teams in India)",
        "Cricket Ranji",
        "Olympic shooting",
        "Chess Olympiad"
      ],
      "correct_answer": 0,
      "explanation": "Santosh Trophy is India's premier inter-state football competition.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Hima Das is known as the \"Dhing Express\" in:",
      "options": [
        "Athletics (sprint)",
        "Swimming",
        "Cycling only",
        "Rowing only"
      ],
      "correct_answer": 0,
      "explanation": "Hima Das is an Indian sprinter who won youth world gold in 400m.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Javelin throw distance is measured in:",
      "options": [
        "Metres",
        "Kilograms",
        "Seconds",
        "Litres"
      ],
      "correct_answer": 0,
      "explanation": "Field throw events are measured in metres.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The BCCI's headquarters is in:",
      "options": [
        "Mumbai",
        "New Delhi only",
        "Kolkata only",
        "Chennai only"
      ],
      "correct_answer": 0,
      "explanation": "BCCI is headquartered in Mumbai.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which Indian woman won Olympic silver in weightlifting at Tokyo 2020?",
      "options": [
        "Mirabai Chanu",
        "PV Sindhu",
        "Mary Kom",
        "Saina Nehwal"
      ],
      "correct_answer": 0,
      "explanation": "Mirabai Chanu won silver in the 49kg category at Tokyo 2020.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The ICC headquarters is located in:",
      "options": [
        "Dubai",
        "Mumbai",
        "London only historically exclusive now",
        "Singapore"
      ],
      "correct_answer": 0,
      "explanation": "ICC is headquartered in Dubai, UAE.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Kabaddi was included prominently in which multi-sport Asian event showcasing India's strength?",
      "options": [
        "Asian Games",
        "Winter Olympics only",
        "Tour de France",
        "Wimbledon"
      ],
      "correct_answer": 0,
      "explanation": "Kabaddi is contested at the Asian Games, where India is traditionally dominant.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Olympic motto \"Citius, Altius, Fortius\" means:",
      "options": [
        "Faster, Higher, Stronger",
        "Peace, Love, Harmony",
        "One Earth One Family",
        "Unity in Diversity"
      ],
      "correct_answer": 0,
      "explanation": "The Olympic motto is Faster, Higher, Stronger (with \"Together\" later added).",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Who captained India in the ICC Men's Cricket World Cup 2023?",
      "options": [
        "Rohit Sharma",
        "Virat Kohli",
        "MS Dhoni",
        "Hardik Pandya"
      ],
      "correct_answer": 0,
      "explanation": "Rohit Sharma captained India in the 2023 ODI World Cup.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Bajrang Punia is an Olympic medallist in which sport?",
      "options": [
        "Wrestling",
        "Boxing",
        "Weightlifting",
        "Judo"
      ],
      "correct_answer": 0,
      "explanation": "Bajrang Punia won bronze in freestyle wrestling at Tokyo 2020.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Ravi Kumar Dahiya won an Olympic silver at Tokyo 2020 in:",
      "options": [
        "Wrestling",
        "Boxing",
        "Hockey",
        "Athletics"
      ],
      "correct_answer": 0,
      "explanation": "Ravi Kumar Dahiya won silver in 57kg freestyle wrestling.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Lovlina Borgohain won an Olympic medal in:",
      "options": [
        "Boxing",
        "Wrestling",
        "Shooting",
        "Archery"
      ],
      "correct_answer": 0,
      "explanation": "Lovlina Borgohain won boxing bronze at Tokyo 2020 and competed at Paris 2024.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The term \"hat-trick\" in cricket means:",
      "options": [
        "Three wickets in three consecutive legal balls",
        "Three sixes in an over only",
        "Three centuries in a series only",
        "Three run-outs in an innings"
      ],
      "correct_answer": 0,
      "explanation": "A hat-trick is three wickets in three consecutive legal deliveries.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which Indian state hosted the FIH Hockey World Cup 2023 (men)?",
      "options": [
        "Odisha",
        "Kerala",
        "Goa",
        "Sikkim"
      ],
      "correct_answer": 0,
      "explanation": "Odisha hosted the FIH Men's Hockey World Cup 2023 in Bhubaneswar–Rourkela.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Smriti Mandhana is a leading Indian player in:",
      "options": [
        "Women's cricket",
        "Women's hockey",
        "Badminton",
        "Tennis"
      ],
      "correct_answer": 0,
      "explanation": "Smriti Mandhana is a top Indian women's cricket batter.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The ICC World Test Championship final 2023 was won by:",
      "options": [
        "Australia",
        "India",
        "England",
        "South Africa"
      ],
      "correct_answer": 0,
      "explanation": "Australia defeated India in the WTC final 2023 at The Oval.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    }
  ],
  "science-tech-news": [
    {
      "question_text": "Chandrayaan-3 soft-landed near the Moon's south pole in which year?",
      "options": [
        "2023",
        "2021",
        "2019",
        "2024"
      ],
      "correct_answer": 0,
      "explanation": "Chandrayaan-3 landed successfully on 23 August 2023.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Aditya-L1 is ISRO's mission to study the:",
      "options": [
        "Sun",
        "Mars",
        "Venus",
        "Jupiter"
      ],
      "correct_answer": 0,
      "explanation": "Aditya-L1 is India's first dedicated solar observatory at L1.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Gaganyaan is ISRO's programme for:",
      "options": [
        "Human spaceflight",
        "Only Mars sample return",
        "Only lunar hotels",
        "Only asteroid mining"
      ],
      "correct_answer": 0,
      "explanation": "Gaganyaan aims to send Indian astronauts to low Earth orbit.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The lunar rover on Chandrayaan-3 was named:",
      "options": [
        "Pragyan",
        "Sojourner",
        "Yutu",
        "Zhurong"
      ],
      "correct_answer": 0,
      "explanation": "Pragyan rover deployed from the Vikram lander on Chandrayaan-3.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Chandrayaan-3's lander was named:",
      "options": [
        "Vikram",
        "Phoenix",
        "Curiosity",
        "Insight"
      ],
      "correct_answer": 0,
      "explanation": "The Vikram lander achieved soft landing for Chandrayaan-3.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "ISRO's headquarters is in:",
      "options": [
        "Bengaluru",
        "Mumbai",
        "Chennai",
        "Hyderabad"
      ],
      "correct_answer": 0,
      "explanation": "ISRO is headquartered in Bengaluru.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's first solar mission Aditya-L1 was launched by which rocket family vehicle?",
      "options": [
        "PSLV",
        "Only GSLV-Mk III exclusive always",
        "Only Falcon 9",
        "Only Ariane without ISRO"
      ],
      "correct_answer": 0,
      "explanation": "Aditya-L1 was launched aboard PSLV-C57 in September 2023.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "NISAR is an Earth-observation mission collaboration between ISRO and:",
      "options": [
        "NASA",
        "ESA only",
        "JAXA only",
        "CNSA only"
      ],
      "correct_answer": 0,
      "explanation": "NISAR is a joint NASA–ISRO synthetic aperture radar mission.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's Space Policy 2023 encourages:",
      "options": [
        "Private sector participation in space activities",
        "Banning all private launches",
        "Ending ISRO",
        "Only military secrecy with zero commercial"
      ],
      "correct_answer": 0,
      "explanation": "The 2023 Space Policy opens avenues for non-governmental entities.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "5G services in India are regulated/spectrum-managed with key role of:",
      "options": [
        "DoT / TRAI framework",
        "Only WHO",
        "Only UNESCO",
        "Only ICC"
      ],
      "correct_answer": 0,
      "explanation": "Telecom spectrum and licensing involve Department of Telecommunications and TRAI.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's semiconductor push is driven through the:",
      "options": [
        "India Semiconductor Mission / Semicon India",
        "Only ISRO chip fab for phones",
        "Only RBI mint",
        "Only FSSAI"
      ],
      "correct_answer": 0,
      "explanation": "ISM under MeitY drives incentives for fabs and OSAT units.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "COVID-19 vaccines Covaxin and Covishield were associated with India's:",
      "options": [
        "Indigenous and partnership vaccine drive",
        "Only imported mRNA exclusive forever",
        "Only herbal-only policy",
        "Ban on all vaccines"
      ],
      "correct_answer": 0,
      "explanation": "Covaxin (Bharat Biotech) and Covishield (SII/AstraZeneca) were widely used in India.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The National Quantum Mission aims to develop:",
      "options": [
        "Quantum computing, communication and sensing",
        "Only steam engines",
        "Only diesel locomotives",
        "Only coal gasifiers"
      ],
      "correct_answer": 0,
      "explanation": "NQM supports R&D in quantum technologies.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "ChatGPT-era policy debates in India led to advisories by:",
      "options": [
        "MeitY on AI intermediaries / deepfakes",
        "Only BCCI",
        "Only IOC",
        "Only FIFA"
      ],
      "correct_answer": 0,
      "explanation": "MeitY issued advisories on AI-generated content and intermediaries.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's first dedicated astronomy satellite AstroSat studies:",
      "options": [
        "Cosmic sources across UV/optical/X-ray",
        "Only ocean salinity",
        "Only crop insurance",
        "Only traffic density"
      ],
      "correct_answer": 0,
      "explanation": "AstroSat is India's multi-wavelength space observatory.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "SSLV developed by ISRO is a:",
      "options": [
        "Small Satellite Launch Vehicle",
        "Supersonic passenger jet",
        "Submarine",
        "Solar sail ship"
      ],
      "correct_answer": 0,
      "explanation": "SSLV is designed for low-cost launch of small satellites.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "LVM3 (GSLV Mk III) is known for launching:",
      "options": [
        "Heavier payloads including Chandrayaan-2/3 era missions",
        "Only weather balloons",
        "Only drones",
        "Only sounding rockets under 1 kg"
      ],
      "correct_answer": 0,
      "explanation": "LVM3 is ISRO's heavy-lift launcher.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The term \"NavIC\" refers to India's:",
      "options": [
        "Regional navigation satellite system",
        "National cricket index",
        "Naval infantry corps only",
        "Nutrition vitamin code"
      ],
      "correct_answer": 0,
      "explanation": "NavIC (IRNSS) is India's regional satellite navigation system.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Three-parent baby / mitochondrial donation debates relate to:",
      "options": [
        "Assisted reproductive biotechnology ethics",
        "Only rocket fuel chemistry",
        "Only 5G towers",
        "Only semiconductor doping"
      ],
      "correct_answer": 0,
      "explanation": "Mitochondrial replacement techniques raise bioethics and regulation issues.",
      "difficulty": "hard",
      "exam_types": [
        "upsc",
        "tnpsc"
      ]
    },
    {
      "question_text": "India's National Supercomputing Mission supports:",
      "options": [
        "High-performance computing infrastructure",
        "Only abacus training",
        "Only typewriters",
        "Only fax networks"
      ],
      "correct_answer": 0,
      "explanation": "NSM builds and deploys supercomputers across institutions.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "UPI was developed by NPCI; a related tech stack often cited with ONDC is part of India's:",
      "options": [
        "Digital Public Infrastructure (DPI)",
        "Only NATO networks",
        "Only SWIFT replacement for sports",
        "Only Olympic timing"
      ],
      "correct_answer": 0,
      "explanation": "India's DPI includes Aadhaar, UPI, DigiLocker, Account Aggregator, ONDC, etc.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Open Network for Digital Commerce (ONDC) aims to:",
      "options": [
        "Democratise digital commerce via open protocols",
        "Nationalise all kirana shops",
        "Ban e-commerce",
        "Replace RBI"
      ],
      "correct_answer": 0,
      "explanation": "ONDC is an open network for buyer–seller discovery beyond walled gardens.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "mRNA vaccine technology gained global prominence during:",
      "options": [
        "COVID-19 pandemic",
        "1918 only exclusively",
        "Polio 1950s only",
        "Smallpox eradication only"
      ],
      "correct_answer": 0,
      "explanation": "Pfizer-BioNTech and Moderna mRNA vaccines were pivotal in COVID-19 response.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's first human spaceflight crew candidates are often called:",
      "options": [
        "Vyomanauts / Gaganyatris",
        "Astronauts of NASA only exclusive",
        "Taikonauts only",
        "Cosmonauts of Roscosmos only"
      ],
      "correct_answer": 0,
      "explanation": "Indian crew for Gaganyaan are referred to as Gaganyatris/vyomanauts in popular CA.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The James Webb Space Telescope is primarily a project of:",
      "options": [
        "NASA with ESA/CSA partners",
        "ISRO alone",
        "Only CNSA",
        "Only private SpaceX telescope"
      ],
      "correct_answer": 0,
      "explanation": "JWST is led by NASA with ESA and CSA participation.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's DRAV (Drone Rules) reforms aim to:",
      "options": [
        "Ease drone operations and manufacturing",
        "Ban all drones forever",
        "Allow only foreign military drones",
        "Replace ISRO launchers with drones"
      ],
      "correct_answer": 0,
      "explanation": "India liberalised drone rules to promote the drone ecosystem.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PLI for drones and IT hardware is part of India's push for:",
      "options": [
        "Domestic manufacturing",
        "Only imports forever",
        "Only service visas",
        "Only tourism"
      ],
      "correct_answer": 0,
      "explanation": "Production Linked Incentive schemes boost manufacturing including electronics/drones.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The square kilometre array (SKA) project in which India participates relates to:",
      "options": [
        "Radio astronomy",
        "Particle collider only",
        "Nuclear fusion only",
        "Quantum radar only"
      ],
      "correct_answer": 0,
      "explanation": "SKA is a next-generation international radio telescope project.",
      "difficulty": "hard",
      "exam_types": [
        "upsc",
        "tnpsc"
      ]
    },
    {
      "question_text": "India's first privately developed rocket launch milestones are associated with startups like:",
      "options": [
        "Skyroot / Agnikul ecosystem",
        "Only NASA Jet Propulsion alone",
        "Only ESA ArianeGroup as Indian",
        "Only Roscosmos"
      ],
      "correct_answer": 0,
      "explanation": "Skyroot (Vikram-S) and Agnikul marked private launch progress in India.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Chandrayaan-2 orbiter continues to:",
      "options": [
        "Map and study the Moon from orbit",
        "Land humans on Mars",
        "Power 5G towers",
        "Mine lunar helium commercially already"
      ],
      "correct_answer": 0,
      "explanation": "Despite lander failure, Chandrayaan-2 orbiter remains scientifically active.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Artemis programme of NASA aims to:",
      "options": [
        "Return humans to the Moon",
        "Ban lunar science",
        "Replace ISS with hotels only in 2020",
        "Mine Antarctica"
      ],
      "correct_answer": 0,
      "explanation": "Artemis targets sustainable lunar exploration with international partners.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India signed the Artemis Accords indicating interest in:",
      "options": [
        "Norms for peaceful lunar/space exploration cooperation",
        "Military occupation of Moon",
        "Withdrawal from UN",
        "Leaving ISRO"
      ],
      "correct_answer": 0,
      "explanation": "India joined the Artemis Accords in 2023.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Param Siddhi and similar systems in India are:",
      "options": [
        "Supercomputers",
        "ICBM names only",
        "Cricket rankings",
        "UPI apps"
      ],
      "correct_answer": 0,
      "explanation": "PARAM series includes Indian supercomputers under NSM.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The term \"deepfake\" in tech policy refers to:",
      "options": [
        "AI-generated synthetic media impersonation",
        "Deep sea mining robots only",
        "Underground metro only",
        "Deep learning GPUs only as hardware"
      ],
      "correct_answer": 0,
      "explanation": "Deepfakes are synthetic media often used for misinformation; India issued advisories.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's CERT-In issues directions related to:",
      "options": [
        "Cybersecurity incident reporting",
        "Only cricket anti-corruption",
        "Only food labelling",
        "Only wildlife census"
      ],
      "correct_answer": 0,
      "explanation": "CERT-In is India's national cybersecurity incident response agency.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Higgs boson was discovered at:",
      "options": [
        "CERN's LHC",
        "ISRO SDSC",
        "BARC only exclusive",
        "NASA JPL only"
      ],
      "correct_answer": 0,
      "explanation": "The Higgs boson was discovered in 2012 at CERN's Large Hadron Collider.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's nuclear power programme is guided historically by the:",
      "options": [
        "Three-stage nuclear programme (Bhabha)",
        "Only coal phase-out Act",
        "Only solar mission exclusive",
        "Only hydro policy"
      ],
      "correct_answer": 0,
      "explanation": "Homi Bhabha outlined India's three-stage nuclear power programme.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Tokamak devices are associated with research in:",
      "options": [
        "Nuclear fusion",
        "Only fission bombs",
        "Only solar PV cells",
        "Only wind turbines"
      ],
      "correct_answer": 0,
      "explanation": "Tokamaks confine plasma for fusion research (e.g., ITER).",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "ITER project involves India as a:",
      "options": [
        "Partner country in fusion research",
        "Non-participant",
        "Only observer without contribution",
        "Host of ITER in Mumbai"
      ],
      "correct_answer": 0,
      "explanation": "ITER is in France; India is a full partner.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Genome India Project aims to:",
      "options": [
        "Catalogue genetic variation in Indian populations",
        "Clone humans",
        "Replace Aadhaar biometrics with DNA only",
        "Sequence only crops exclusive"
      ],
      "correct_answer": 0,
      "explanation": "Genome India seeks a reference of Indian genetic diversity for research/health.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "CRISPR technology is used for:",
      "options": [
        "Gene editing",
        "Only rocket guidance",
        "Only 5G modulation",
        "Only UPI encryption"
      ],
      "correct_answer": 0,
      "explanation": "CRISPR-Cas systems enable precise genome editing.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's first 5G services were rolled out commercially around:",
      "options": [
        "2022",
        "2010",
        "2000",
        "1995"
      ],
      "correct_answer": 0,
      "explanation": "India launched commercial 5G services in October 2022.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "LiFE mission promoted by India links lifestyle choices to:",
      "options": [
        "Environment and climate action",
        "Only stock trading",
        "Only chess openings",
        "Only Olympic diet exclusively"
      ],
      "correct_answer": 0,
      "explanation": "Mission LiFE emphasises sustainable lifestyles for climate goals.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "EOS series satellites of ISRO are primarily for:",
      "options": [
        "Earth observation",
        "Only navigation",
        "Only communication TV",
        "Only crewed capsules"
      ],
      "correct_answer": 0,
      "explanation": "EOS (Earth Observation Satellite) naming is used for remote-sensing missions.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's National AI Strategy / responsible AI discussions are steered notably by:",
      "options": [
        "NITI Aayog / MeitY policy tracks",
        "Only ICC",
        "Only IOC",
        "Only FIFA"
      ],
      "correct_answer": 0,
      "explanation": "NITI Aayog and MeitY have led AI strategy and governance discussions.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Mangalyaan (Mars Orbiter Mission) made India the first Asian nation to:",
      "options": [
        "Reach Mars orbit on first attempt",
        "Land humans on Mars",
        "Mine Phobos",
        "Build a Martian city"
      ],
      "correct_answer": 0,
      "explanation": "MOM/Mangalyaan succeeded in Mars orbit in 2014 on India's first attempt.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Shukrayaan is a proposed ISRO mission concept related to:",
      "options": [
        "Venus exploration",
        "Only Mercury sample return done",
        "Only Pluto flyby done by ISRO",
        "Only Saturn rings colony"
      ],
      "correct_answer": 0,
      "explanation": "Shukrayaan refers to ISRO's planned Venus mission studies.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Reusable launch vehicle technology demonstrators by ISRO include:",
      "options": [
        "RLV-TD / Pushpak landing experiments",
        "Only hot-air balloons",
        "Only gliders without rockets",
        "Only helicopters"
      ],
      "correct_answer": 0,
      "explanation": "ISRO has tested RLV technology demonstrators including landing experiments.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Indian Regional Navigation Satellite System is also called:",
      "options": [
        "NavIC",
        "GPS exclusively Indian-owned",
        "Galileo India",
        "BeiDou India"
      ],
      "correct_answer": 0,
      "explanation": "NavIC is the operational name for IRNSS.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Bharat 6G Vision documents relate to:",
      "options": [
        "Next-generation telecom research roadmap",
        "Only 2G revival",
        "Only postal telegraphs",
        "Only satellite TV DTH exclusive"
      ],
      "correct_answer": 0,
      "explanation": "India released Bharat 6G vision for future telecom R&D.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Semiconductors are fundamental to:",
      "options": [
        "Electronics and computing chips",
        "Only organic farming",
        "Only cement chemistry",
        "Only textile dyes"
      ],
      "correct_answer": 0,
      "explanation": "Semiconductor chips power modern electronics.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Raman effect, commemorated on National Science Day, was discovered by:",
      "options": [
        "CV Raman",
        "Homi Bhabha",
        "Vikram Sarabhai",
        "APJ Abdul Kalam"
      ],
      "correct_answer": 0,
      "explanation": "National Science Day (28 Feb) marks CV Raman's discovery of the Raman effect.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Vikram Sarabhai is regarded as a father figure of India's:",
      "options": [
        "Space programme",
        "Green Revolution alone",
        "White Revolution alone",
        "IT services alone"
      ],
      "correct_answer": 0,
      "explanation": "Vikram Sarabhai was foundational to India's space programme.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "APJ Abdul Kalam was closely associated with India's:",
      "options": [
        "Missile and space-technology programmes",
        "Only cricket administration",
        "Only film censorship",
        "Only RBI monetary policy"
      ],
      "correct_answer": 0,
      "explanation": "Kalam contributed to missile development and was known as Missile Man of India.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The International Space Station orbits in:",
      "options": [
        "Low Earth orbit",
        "Geostationary orbit only",
        "Lunar surface",
        "Mars orbit"
      ],
      "correct_answer": 0,
      "explanation": "The ISS orbits in low Earth orbit.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Quantum entanglement is a phenomenon relevant to:",
      "options": [
        "Quantum communication and computing",
        "Only classical steam engines",
        "Only Newtonian billiards exclusive",
        "Only chemical titration"
      ],
      "correct_answer": 0,
      "explanation": "Entanglement underpins quantum information science.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "ISRO's commercial arm that helps market launch services is:",
      "options": [
        "NSIL (NewSpace India Limited)",
        "ISRO Tours Ltd",
        "BCCI Space Wing",
        "NPCI Rockets"
      ],
      "correct_answer": 0,
      "explanation": "NSIL is the commercial arm of ISRO/DOS.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Antrix Corporation historically served as:",
      "options": [
        "ISRO's commercial marketing arm (predecessor era)",
        "Only a cricket board",
        "Only a bank",
        "Only a film studio"
      ],
      "correct_answer": 0,
      "explanation": "Antrix was ISRO's earlier commercial entity; NSIL now leads many commercial roles.",
      "difficulty": "hard",
      "exam_types": [
        "upsc",
        "tnpsc"
      ]
    },
    {
      "question_text": "India's Chandrayaan-1 mission famously helped confirm:",
      "options": [
        "Signatures of water/hydroxyl on the Moon",
        "Life on Mars",
        "Rings of Venus",
        "Oceans on Mercury"
      ],
      "correct_answer": 0,
      "explanation": "Chandrayaan-1 instruments contributed to evidence of water molecules on the Moon.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    }
  ],
  "govt-schemes": [
    {
      "question_text": "Jal Jeevan Mission (JJM) aims to provide:",
      "options": [
        "Functional household tap connections in rural India",
        "Only urban metro tickets",
        "Only free smartphones",
        "Only LPG connections"
      ],
      "correct_answer": 0,
      "explanation": "JJM targets Har Ghar Jal — tap water to every rural household.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PM-KISAN provides income support of how much per year to eligible farmer families (as commonly cited)?",
      "options": [
        "₹6,000 in three instalments",
        "₹60,000 monthly",
        "₹600 one-time only",
        "₹6 lakh monthly"
      ],
      "correct_answer": 0,
      "explanation": "PM-KISAN provides ₹6,000 per year in three equal instalments.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Ayushman Bharat PM-JAY health cover is up to:",
      "options": [
        "₹5 lakh per family per year",
        "₹50,000 only",
        "₹5,000 only",
        "Unlimited foreign treatment without caps stated as ₹5"
      ],
      "correct_answer": 0,
      "explanation": "PM-JAY provides health coverage up to ₹5 lakh per family per year.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "UDAN scheme is related to:",
      "options": [
        "Regional air connectivity",
        "Only rural toilets",
        "Only crop insurance",
        "Only bank accounts"
      ],
      "correct_answer": 0,
      "explanation": "UDAN (Ude Desh ka Aam Nagrik) boosts regional air connectivity.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PM SVANidhi supports:",
      "options": [
        "Street vendors with working capital loans",
        "Only large corporates",
        "Only export houses",
        "Only defence PSUs"
      ],
      "correct_answer": 0,
      "explanation": "PM SVANidhi provides micro-credit to street vendors.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PM Vishwakarma scheme supports:",
      "options": [
        "Traditional artisans and craftspeople",
        "Only software exporters",
        "Only airline pilots",
        "Only stock brokers"
      ],
      "correct_answer": 0,
      "explanation": "PM Vishwakarma aids artisans with skilling, credit and marketing support.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "National Green Hydrogen Mission targets green hydrogen production scale-up by:",
      "options": [
        "2030",
        "2050 only with no nearer goal",
        "1991",
        "2014 only"
      ],
      "correct_answer": 0,
      "explanation": "The mission sets ambitious green hydrogen production targets toward 2030.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PLI schemes primarily incentivise:",
      "options": [
        "Domestic manufacturing / incremental sales",
        "Only imports of finished goods",
        "Only tourism packages",
        "Only overseas education"
      ],
      "correct_answer": 0,
      "explanation": "Production Linked Incentive schemes reward incremental production in India.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Stand-Up India scheme facilitates loans to:",
      "options": [
        "SC/ST and women entrepreneurs",
        "Only foreign MNCs",
        "Only central ministers",
        "Only cricket franchises"
      ],
      "correct_answer": 0,
      "explanation": "Stand-Up India supports SC/ST and women entrepreneurs with bank loans.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "MUDRA loans under PMMY are categorised as Shishu, Kishore and:",
      "options": [
        "Tarun",
        "Vriddha",
        "Yuva only",
        "Seniors only"
      ],
      "correct_answer": 0,
      "explanation": "MUDRA categories are Shishu, Kishore and Tarun by loan size.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Beti Bachao Beti Padhao aims to address:",
      "options": [
        "Child sex ratio and girl child education/empowerment",
        "Only boys' cricket coaching",
        "Only male literacy exclusive",
        "Only defence recruitment"
      ],
      "correct_answer": 0,
      "explanation": "BBBP focuses on declining child sex ratio and related empowerment.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Swachh Bharat Mission initially focused heavily on:",
      "options": [
        "Eliminating open defecation / sanitation",
        "Only bullet trains",
        "Only 5G towers",
        "Only spaceports"
      ],
      "correct_answer": 0,
      "explanation": "SBM prioritised toilets and sanitation behaviour change.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PMAY (Urban/Gramin) relates to:",
      "options": [
        "Housing for all",
        "Only airport runways",
        "Only stadiums",
        "Only SEZ factories"
      ],
      "correct_answer": 0,
      "explanation": "Pradhan Mantri Awas Yojana provides housing support in urban and rural areas.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "National Education Policy 2020 is implemented with schemes like:",
      "options": [
        "Samagra Shiksha among others",
        "Only PM-KISAN",
        "Only UDAN flights to schools",
        "Only PLI for textbooks exclusive"
      ],
      "correct_answer": 0,
      "explanation": "Samagra Shiksha and related programmes support school education under NEP goals.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "e-NAM platform is for:",
      "options": [
        "Online agricultural marketing / mandi integration",
        "Only stock market IPOs",
        "Only cinema tickets",
        "Only UPI credit cards exclusive"
      ],
      "correct_answer": 0,
      "explanation": "e-NAM connects agricultural mandis on a national online platform.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PM Fasal Bima Yojana is a:",
      "options": [
        "Crop insurance scheme",
        "Health insurance only",
        "Life insurance only",
        "Vehicle insurance only"
      ],
      "correct_answer": 0,
      "explanation": "PMFBY provides insurance cover against crop losses.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "One Nation One Ration Card enables:",
      "options": [
        "Portability of PDS foodgrain entitlements",
        "Only passport services",
        "Only railway tickets",
        "Only LPG across SAARC"
      ],
      "correct_answer": 0,
      "explanation": "ONORC allows migrant beneficiaries to access ration across states.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "National Health Mission includes components for:",
      "options": [
        "Rural and urban health system strengthening",
        "Only space medicine",
        "Only Olympic athletes exclusive",
        "Only veterinary exports"
      ],
      "correct_answer": 0,
      "explanation": "NHM strengthens public health delivery in rural and urban areas.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "AMRUT mission focuses on:",
      "options": [
        "Urban water supply, sewerage and amenities",
        "Only rural toilets",
        "Only village roads exclusive",
        "Only Himalayan trekking"
      ],
      "correct_answer": 0,
      "explanation": "AMRUT targets urban rejuvenation infrastructure.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Smart Cities Mission aims to develop:",
      "options": [
        "Selected cities with smart infrastructure and services",
        "Only new Union Territories",
        "Only villages as metros",
        "Only SEZs without cities"
      ],
      "correct_answer": 0,
      "explanation": "Smart Cities Mission funds area-based and pan-city smart solutions.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "National Solar Mission is part of India's push for:",
      "options": [
        "Renewable energy capacity",
        "Only coal expansion exclusive",
        "Only diesel subsidies forever",
        "Only nuclear ban"
      ],
      "correct_answer": 0,
      "explanation": "It is a key mission under India's solar/renewables expansion.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PM-JANMAN relates to outreach for:",
      "options": [
        "Particularly Vulnerable Tribal Groups (PVTGs)",
        "Only urban startups",
        "Only NRIs",
        "Only defence veterans exclusive"
      ],
      "correct_answer": 0,
      "explanation": "PM-JANMAN targets development interventions for PVTGs.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Atal Mission for Rejuvenation and Urban Transformation acronym is:",
      "options": [
        "AMRUT",
        "AMRITA",
        "ATMANIRBHAR only",
        "AYUSHMAN only"
      ],
      "correct_answer": 0,
      "explanation": "AMRUT expands to Atal Mission for Rejuvenation and Urban Transformation.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Day-NRLM (National Rural Livelihoods Mission) focuses on:",
      "options": [
        "Women SHGs and rural livelihoods",
        "Only large industry PLI",
        "Only metro rail",
        "Only airports"
      ],
      "correct_answer": 0,
      "explanation": "NRLM/DAY-NRLM organises rural poor into SHGs for livelihoods.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PLI for Advanced Chemistry Cell (ACC) battery storage supports:",
      "options": [
        "Domestic battery manufacturing ecosystem",
        "Only petrol pumps",
        "Only LPG cylinders",
        "Only firewood stoves"
      ],
      "correct_answer": 0,
      "explanation": "ACC PLI incentivises advanced battery cell manufacturing in India.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "SVAMITVA scheme provides:",
      "options": [
        "Property cards using drone survey in villages",
        "Only urban skyscraper titles",
        "Only forest mining leases",
        "Only coastal casino licences"
      ],
      "correct_answer": 0,
      "explanation": "SVAMITVA maps rural inhabited areas for property rights documentation.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "National Logistics Policy aims to reduce:",
      "options": [
        "Logistics cost as share of GDP / improve efficiency",
        "Only cricket logistics",
        "Only Olympic village costs",
        "Only textbook prices exclusive"
      ],
      "correct_answer": 0,
      "explanation": "NLP seeks to make logistics more efficient and competitive.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PM Gati Shakti National Master Plan integrates:",
      "options": [
        "Infrastructure ministries on a common GIS platform",
        "Only school timetables",
        "Only IPL schedules",
        "Only film censorship boards"
      ],
      "correct_answer": 0,
      "explanation": "Gati Shakti coordinates multi-modal infrastructure planning.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    }
  ]
};

const TOPICS = Object.keys(PACKS);

function keyFor(topic) {
  return 'quiz:subject:current_affairs:tnpsc:' + topic;
}

async function pipeline(url, token, commands) {
  const res = await fetch(String(url).replace(/\/$/, '') + '/pipeline', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error('pipeline HTTP ' + res.status + ' ' + t.slice(0, 300));
  }
  return res.json();
}

async function llens(url, token, keys) {
  const raw = await pipeline(
    url,
    token,
    keys.map((k) => ['LLEN', k]),
  );
  const out = {};
  keys.forEach((k, i) => {
    out[k] = raw[i] && raw[i].result != null ? raw[i].result : raw[i];
  });
  return out;
}

async function rpushPipeline(url, token, key, items) {
  // Upstash pipeline: one RPUSH with many values
  const payload = items.map((q) => (typeof q === 'string' ? q : JSON.stringify(q)));
  // Chunk to avoid oversized single commands (e.g. 40 per RPUSH)
  const CHUNK = 40;
  let last = null;
  for (let i = 0; i < payload.length; i += CHUNK) {
    const slice = payload.slice(i, i + CHUNK);
    const raw = await pipeline(url, token, [['RPUSH', key, ...slice]]);
    last = raw[0];
  }
  return last;
}

async function main() {
  const env = loadEnv();
  const url = env.EXPO_PUBLIC_UPSTASH_REDIS_REST_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.EXPO_PUBLIC_UPSTASH_REDIS_REST_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error('Missing EXPO_PUBLIC_UPSTASH_REDIS_REST_URL/TOKEN in C:/mindwhite/.env');

  // Optional relevance filter if present on Windows tree
  let filterForPush = null;
  try {
    const safe = require('C:/mindwhite/scripts/lib/safe-quiz-rpush.cjs');
    filterForPush = safe.filterForPush;
  } catch (e) {
    console.warn('safe-quiz-rpush not loaded; pushing without local filter:', e.message);
  }

  const keys = TOPICS.map(keyFor);
  const before = await llens(url, token, keys);
  console.log('BEFORE LLEN');
  for (const k of keys) console.log(before[k], k);

  const push = {};
  for (const topic of TOPICS) {
    const key = keyFor(topic);
    let items = dedupe(PACKS[topic] || []);
    let rejected = 0;
    if (filterForPush) {
      const fr = filterForPush(items, key);
      rejected = fr.rejected.length;
      items = fr.kept;
    }
    console.log('PACK', topic, 'deduped/filter kept', items.length, 'rejected', rejected);
    if (!items.length) {
      push[topic] = { key, total: (PACKS[topic] || []).length, kept: 0, rejected, pushed: 0 };
      continue;
    }
    const res = await rpushPipeline(url, token, key, items);
    push[topic] = {
      key,
      total: (PACKS[topic] || []).length,
      kept: items.length,
      rejected,
      pushed: items.length,
      rpushResult: res && res.result != null ? res.result : res,
    };
    console.log('PUSHED', topic, items.length);
  }

  const after = await llens(url, token, keys);
  console.log('AFTER LLEN');
  for (const k of keys) console.log(after[k], k);

  const summary = {
    at: new Date().toISOString(),
    focus: 'seed-upsc-current-affairs-grow',
    packSizes: Object.fromEntries(TOPICS.map((t) => [t, (PACKS[t] || []).length])),
    before,
    push,
    after,
    keys,
  };

  const outPath = 'C:/Users/ragul/agent-tools/mindwhite-audit/seed-ca-result.json';
  try {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
  } catch (_) {}
  fs.writeFileSync(outPath, JSON.stringify(summary, null, 2));
  console.log('Wrote', outPath);
  console.log(JSON.stringify({ packSizes: summary.packSizes }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
