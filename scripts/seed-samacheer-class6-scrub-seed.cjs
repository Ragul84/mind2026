/**
 * Scrub Samacheer class6 geography/polity meta junk into quarantine,
 * then seed ~40 clean generated questions each via safeRpush.
 */
const fs = require('fs');
const path = require('path');
const { safeRpush } = require('./lib/safe-quiz-rpush.cjs');

function loadEnv() {
  const env = {};
  const p = path.resolve(__dirname, '../.env');
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m) env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, '');
  }
  return env;
}

const META_RE =
  /(syllabus|publication|publisher|textbook|booklet|first term|second term|third term|science book|given passage|this passage|provided (textbook|passage)|pattern in which|new syllabus|under which.*published|\bedition\b|preface|foreword|qr code|title page|cover page|answer key|our textbook|this textbook|textbook page|concept map|samacheer kalvi|term\s*(vi|vii|viii|ix|x)\b|book for the first time)/i;

function isMeta(q) {
  const text = String(q.question_text || q.question || q.prompt || q.passage || '');
  return META_RE.test(text);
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

async function redisFetch(url, token, pathSuffix, body) {
  const r = await fetch(url.replace(/\/$/, '') + pathSuffix, {
    method: body !== undefined ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + token,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) {
    const t = await r.text();
    throw new Error('Redis ' + pathSuffix + ' -> ' + r.status + ' ' + t.slice(0, 200));
  }
  return r.json();
}

async function pipeline(url, token, cmds) {
  return redisFetch(url, token, '/pipeline', cmds);
}

const GEO_CLASS6 = [
  {"question_text": "Which is the largest continent in the world?", "options": ["Africa", "Asia", "Europe", "North America"], "correct_answer": 1, "explanation": "Asia is the largest continent by both area and population.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The Earth rotates from:", "options": ["East to West", "West to East", "North to South", "South to North"], "correct_answer": 1, "explanation": "Earth rotates west to east, which causes the sun to appear to rise in the east.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which layer of the Earth is liquid?", "options": ["Crust", "Mantle", "Outer core", "Inner core"], "correct_answer": 2, "explanation": "The outer core is molten (liquid) iron-nickel; the inner core is solid.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Maps that show political boundaries are called:", "options": ["Physical maps", "Political maps", "Thematic maps", "Topographic maps"], "correct_answer": 1, "explanation": "Political maps show countries, states, and boundaries.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The imaginary line that divides Earth into Northern and Southern Hemispheres is the:", "options": ["Prime Meridian", "Tropic of Cancer", "Equator", "Arctic Circle"], "correct_answer": 2, "explanation": "The Equator (0° latitude) divides Earth into Northern and Southern Hemispheres.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which planet is known as the Blue Planet?", "options": ["Mars", "Venus", "Earth", "Neptune"], "correct_answer": 2, "explanation": "Earth appears blue from space due to oceans covering most of its surface.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The scale of a map helps us to find:", "options": ["Direction only", "Actual distance on ground", "Climate", "Population"], "correct_answer": 1, "explanation": "Map scale converts map distance into real ground distance.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which is the longest river in India?", "options": ["Yamuna", "Godavari", "Ganga", "Narmada"], "correct_answer": 2, "explanation": "The Ganga is the longest river flowing within India among the major Indian rivers commonly taught at this level.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Tamil Nadu is located in which part of India?", "options": ["North-west", "North-east", "South", "Central"], "correct_answer": 2, "explanation": "Tamil Nadu is a southern state of India on the Coromandel Coast.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The capital of Tamil Nadu is:", "options": ["Madurai", "Coimbatore", "Chennai", "Tiruchirappalli"], "correct_answer": 2, "explanation": "Chennai is the capital city of Tamil Nadu.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which ocean lies to the east of Tamil Nadu?", "options": ["Arabian Sea", "Bay of Bengal", "Indian Ocean only", "Pacific Ocean"], "correct_answer": 1, "explanation": "The Bay of Bengal borders Tamil Nadu on the east.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "A globe is a:", "options": ["Flat map", "Model of the Earth", "Type of compass", "Weather instrument"], "correct_answer": 1, "explanation": "A globe is a spherical model representing Earth.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Latitudes are imaginary lines that run:", "options": ["North–South", "East–West", "Diagonal", "Only through poles"], "correct_answer": 1, "explanation": "Latitudes are parallel lines running east–west; longitudes run north–south.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The Prime Meridian passes through:", "options": ["New Delhi", "Greenwich", "Tokyo", "Cairo"], "correct_answer": 1, "explanation": "The Prime Meridian (0° longitude) passes through Greenwich, London.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which of these is a physical feature?", "options": ["District boundary", "Mountain", "State capital", "Highway number"], "correct_answer": 1, "explanation": "Mountains are natural physical features of the Earth.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The Southernmost tip of the Indian mainland is near:", "options": ["Kanyakumari", "Rameswaram", "Thoothukudi", "Nagapattinam"], "correct_answer": 0, "explanation": "Kanyakumari is at the southern tip of the Indian mainland.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which gas is most abundant in Earth's atmosphere?", "options": ["Oxygen", "Carbon dioxide", "Nitrogen", "Hydrogen"], "correct_answer": 2, "explanation": "Nitrogen makes up about 78% of Earth's atmosphere.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Day and night are caused by Earth's:", "options": ["Revolution", "Rotation", "Tilt only", "Magnetic field"], "correct_answer": 1, "explanation": "Earth's rotation on its axis causes day and night.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "A year has seasons mainly because of Earth's:", "options": ["Distance from Moon", "Tilt and revolution around the Sun", "Speed of rotation only", "Ocean currents"], "correct_answer": 1, "explanation": "Earth's axial tilt and revolution around the Sun create seasons.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which is a neighbouring country of India to the north?", "options": ["Sri Lanka", "Maldives", "Nepal", "Indonesia"], "correct_answer": 2, "explanation": "Nepal shares India's northern border in the Himalayan region.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The Western Ghats in Tamil Nadu are also associated with which hills?", "options": ["Aravalli", "Nilgiri", "Vindhya", "Satpura"], "correct_answer": 1, "explanation": "The Nilgiri Hills form part of the Western Ghats in Tamil Nadu.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which instrument is used to find directions?", "options": ["Thermometer", "Barometer", "Compass", "Rain gauge"], "correct_answer": 2, "explanation": "A magnetic compass helps find cardinal directions.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Water bodies that are completely surrounded by land are called:", "options": ["Seas", "Oceans", "Lakes", "Straits"], "correct_answer": 2, "explanation": "Lakes are inland water bodies surrounded by land.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The study of Earth and its features is called:", "options": ["History", "Geography", "Civics", "Economics"], "correct_answer": 1, "explanation": "Geography studies Earth's lands, features, inhabitants, and phenomena.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which is the smallest continent?", "options": ["Europe", "Australia", "Antarctica", "South America"], "correct_answer": 1, "explanation": "Australia is the smallest continent.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Soil is important for humans mainly because it helps in:", "options": ["Making steel", "Growing crops", "Producing electricity", "Building satellites"], "correct_answer": 1, "explanation": "Fertile soil supports agriculture and food production.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which of the following is a renewable resource?", "options": ["Coal", "Petroleum", "Solar energy", "Natural gas"], "correct_answer": 2, "explanation": "Solar energy is renewable; fossil fuels are non-renewable.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The Himalayas are an example of:", "options": ["Plateau", "Plain", "Mountain range", "Desert"], "correct_answer": 2, "explanation": "The Himalayas are a major mountain range in northern India.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "India is located in which hemisphere?", "options": ["Southern only", "Northern and Eastern", "Western only", "Southern and Western"], "correct_answer": 1, "explanation": "Most of India lies in the Northern and Eastern Hemispheres.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "A plateau is a:", "options": ["Low flat land near sea", "Elevated flat-topped landform", "Deep valley", "Sandy desert only"], "correct_answer": 1, "explanation": "Plateaus are raised areas with relatively flat tops.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which river is sacred and flows through northern plains of India?", "options": ["Kaveri", "Ganga", "Vaigai", "Thamirabarani"], "correct_answer": 1, "explanation": "The Ganga flows across the northern plains and is culturally significant.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Weather describes conditions of the atmosphere:", "options": ["Over many years", "At a place for a short time", "Only in winter", "Only at night"], "correct_answer": 1, "explanation": "Weather is short-term atmospheric condition; climate is long-term average.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which is the largest ocean on Earth?", "options": ["Atlantic", "Indian", "Pacific", "Arctic"], "correct_answer": 2, "explanation": "The Pacific Ocean is the largest ocean.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Palk Strait separates India from:", "options": ["Pakistan", "Sri Lanka", "Bangladesh", "Myanmar"], "correct_answer": 1, "explanation": "Palk Strait lies between India and Sri Lanka.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which district of Tamil Nadu is known for the hill station Ooty?", "options": ["Nilgiris", "Salem", "Erode", "Dindigul"], "correct_answer": 0, "explanation": "Ooty (Udhagamandalam) is in the Nilgiris district.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Contour lines on a map join places of equal:", "options": ["Temperature", "Rainfall", "Height/elevation", "Population"], "correct_answer": 2, "explanation": "Contour lines connect points of equal elevation.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The Tropic of Cancer passes through:", "options": ["Southern tip of India", "Northern part of India", "Only Antarctica", "Only Europe"], "correct_answer": 1, "explanation": "The Tropic of Cancer (23½°N) passes through northern/central India.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which natural disaster is common along coasts during strong storms?", "options": ["Earthquake only", "Cyclone and storm surge", "Volcano only", "Drought only"], "correct_answer": 1, "explanation": "Coastal regions can face cyclones and related storm surges.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Biosphere includes:", "options": ["Only plants", "Only animals", "All living organisms and their environment", "Only oceans"], "correct_answer": 2, "explanation": "Biosphere is the zone of life on Earth including organisms and their surroundings.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which is a major port city of Tamil Nadu?", "options": ["Chennai", "Hosur", "Karur", "Namakkal"], "correct_answer": 0, "explanation": "Chennai has a major seaport on the Bay of Bengal.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Delta is formed mainly at the:", "options": ["Source of a river", "Mouth of a river", "Mountain peak", "Desert dune"], "correct_answer": 1, "explanation": "River deltas form where a river deposits sediment at its mouth.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which of these helps conserve water?", "options": ["Leaving taps open", "Rainwater harvesting", "Wasting groundwater", "Polluting lakes"], "correct_answer": 1, "explanation": "Rainwater harvesting collects and stores rain for later use.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
];

const POLITY_CLASS6 = [
  {"question_text": "Democracy means rule by the:", "options": ["King", "Army", "People", "Judges only"], "correct_answer": 2, "explanation": "Democracy is a system of government in which power rests with the people.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "India is a:", "options": ["Monarchy", "Democratic Republic", "Dictatorship", "Colony"], "correct_answer": 1, "explanation": "India is a sovereign, socialist, secular, democratic republic.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The Constitution of India came into force on:", "options": ["15 August 1947", "26 January 1950", "26 November 1949", "2 October 1947"], "correct_answer": 1, "explanation": "The Constitution was adopted on 26 November 1949 and came into force on 26 January 1950 (Republic Day).", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Who is known as the Father of the Indian Constitution?", "options": ["Jawaharlal Nehru", "Mahatma Gandhi", "B.R. Ambedkar", "Sardar Patel"], "correct_answer": 2, "explanation": "Dr. B.R. Ambedkar was Chairman of the Drafting Committee.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Fundamental Rights are given in which part of the Constitution?", "options": ["Part I", "Part II", "Part III", "Part IV"], "correct_answer": 2, "explanation": "Part III of the Constitution deals with Fundamental Rights.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which is a Fundamental Right?", "options": ["Right to Property (as FR today)", "Right to Equality", "Directive Principle only", "National Duty only"], "correct_answer": 1, "explanation": "Right to Equality is a Fundamental Right under Articles 14–18.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The President of India is elected by:", "options": ["Direct vote of all citizens", "An electoral college", "The Prime Minister alone", "Supreme Court judges only"], "correct_answer": 1, "explanation": "The President is elected by an electoral college of MPs and MLAs.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The head of the Government of India is the:", "options": ["President", "Prime Minister", "Chief Justice", "Speaker"], "correct_answer": 1, "explanation": "The Prime Minister is the head of government; the President is head of state.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Local self-government in villages is mainly through:", "options": ["Parliament", "Supreme Court", "Panchayats", "Election Commission only"], "correct_answer": 2, "explanation": "Gram Panchayats are the basic units of rural local self-government.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Municipalities look after administration of:", "options": ["Villages only", "Cities and towns", "Union Territories only", "Foreign affairs"], "correct_answer": 1, "explanation": "Urban local bodies (municipalities/corporations) govern towns and cities.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The three organs of government are:", "options": ["Police, Army, Navy", "Legislature, Executive, Judiciary", "Centre, State, Village", "President, Governor, Mayor"], "correct_answer": 1, "explanation": "Legislature makes laws, Executive implements them, Judiciary interprets them.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which body makes laws for the whole of India?", "options": ["State Assembly only", "Parliament", "Gram Sabha", "High Court"], "correct_answer": 1, "explanation": "The Parliament of India makes laws for the Union.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Universal Adult Franchise means:", "options": ["Only men can vote", "Only educated people can vote", "All adult citizens have the right to vote", "Only taxpayers can vote"], "correct_answer": 2, "explanation": "In India, every citizen aged 18+ generally has the right to vote.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The Election Commission of India is responsible for:", "options": ["Making laws", "Conducting free and fair elections", "Collecting taxes", "Running schools"], "correct_answer": 1, "explanation": "The Election Commission conducts elections to Parliament, State Legislatures, and offices of President/Vice-President.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which is NOT a level of government in India?", "options": ["Central", "State", "Local", "Continental"], "correct_answer": 3, "explanation": "India has Union, State, and Local levels of government — not a continental level.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "A secular state means the government:", "options": ["Supports only one religion", "Does not favour any one religion", "Bans all religions", "Is run by priests"], "correct_answer": 1, "explanation": "Secularism in India means equal respect and no state favouritism among religions.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Directive Principles of State Policy are:", "options": ["Enforceable in courts like FRs", "Guidelines for the government to promote welfare", "Rules for cricket", "Army commands"], "correct_answer": 1, "explanation": "DPSPs guide the state in making laws for social and economic welfare; they are not directly enforceable like Fundamental Rights.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The National Flag of India is popularly called:", "options": ["Union Jack", "Tricolour / Tiranga", "Stars and Stripes", "Maple Leaf"], "correct_answer": 1, "explanation": "India's national flag is the Tiranga with saffron, white, and green bands and the Ashoka Chakra.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Who is the first citizen of India?", "options": ["Prime Minister", "Chief Justice", "President", "Speaker of Lok Sabha"], "correct_answer": 2, "explanation": "The President is the first citizen of India.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The Governor is the constitutional head of a:", "options": ["Village", "District", "State", "Municipality"], "correct_answer": 2, "explanation": "The Governor is the constitutional head of a state.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which house is called the Lower House of Parliament?", "options": ["Rajya Sabha", "Lok Sabha", "Vidhan Parishad", "Gram Sabha"], "correct_answer": 1, "explanation": "Lok Sabha is the House of the People (lower house).", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Fundamental Duties were added to the Constitution by which amendment?", "options": ["1st", "42nd", "44th", "73rd"], "correct_answer": 1, "explanation": "Fundamental Duties were added by the 42nd Amendment Act, 1976.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Panchayati Raj was strengthened by which Constitutional Amendment?", "options": ["42nd", "44th", "73rd", "86th"], "correct_answer": 2, "explanation": "The 73rd Amendment (1992) gave constitutional status to Panchayati Raj institutions.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Right against Exploitation prohibits:", "options": ["Education", "Forced labour and child labour in hazardous work", "Voting", "Paying taxes"], "correct_answer": 1, "explanation": "Articles 23–24 prohibit traffic in human beings, begar, and hazardous child labour.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The Supreme Court of India is located in:", "options": ["Mumbai", "Kolkata", "New Delhi", "Chennai"], "correct_answer": 2, "explanation": "The Supreme Court is in New Delhi.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "A Bill becomes an Act when it is:", "options": ["Discussed in newspaper", "Passed by Parliament and assented to by the President", "Written by a minister only", "Approved by police"], "correct_answer": 1, "explanation": "After passage by Parliament, Presidential assent makes a Bill an Act.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which is an example of diversity in India?", "options": ["Same language everywhere", "Many languages, religions, and cultures", "Only one festival", "Single cuisine"], "correct_answer": 1, "explanation": "India is known for unity in diversity across languages, religions, and cultures.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Prejudice means:", "options": ["Treating everyone equally", "Judging people negatively without fair reason", "Helping neighbours", "Voting in elections"], "correct_answer": 1, "explanation": "Prejudice is a preconceived negative opinion not based on reason or experience.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Discrimination based on caste is:", "options": ["Encouraged by Constitution", "Against the spirit of equality and prohibited", "Allowed in schools", "A Fundamental Duty"], "correct_answer": 1, "explanation": "The Constitution prohibits untouchability and caste-based discrimination.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The Gram Sabha consists of:", "options": ["Only the Sarpanch", "All adult voters of the village", "Only teachers", "Only MLAs"], "correct_answer": 1, "explanation": "Gram Sabha includes all registered adult voters of the village Panchayat area.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Who among the following is part of the Executive?", "options": ["Judge of High Court", "Prime Minister and Council of Ministers", "Speaker only as legislator", "Opposition leader only"], "correct_answer": 1, "explanation": "The political executive includes the PM and Council of Ministers.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "India's Parliament is:", "options": ["Unicameral", "Bicameral", "Tricameral", "Not elected"], "correct_answer": 1, "explanation": "Parliament has two houses: Lok Sabha and Rajya Sabha.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The term of Lok Sabha is normally:", "options": ["3 years", "4 years", "5 years", "6 years"], "correct_answer": 2, "explanation": "Lok Sabha's normal term is five years from its first meeting.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which symbol represents justice in many court emblems?", "options": ["Lotus", "Scales / balance", "Peacock", "Wheel only"], "correct_answer": 1, "explanation": "Scales symbolize fairness and balance in justice.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "A citizen can approach court if Fundamental Rights are violated. This is related to:", "options": ["Right to Constitutional Remedies", "Right to Property", "Directive Principles only", "National Anthem rules"], "correct_answer": 0, "explanation": "Article 32 (Right to Constitutional Remedies) allows moving the Supreme Court for enforcement of FRs.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which is a duty of a responsible citizen?", "options": ["Spreading rumours", "Respecting the Constitution and national symbols", "Avoiding voting always", "Damaging public property"], "correct_answer": 1, "explanation": "Respecting the Constitution, institutions, and national symbols is part of civic responsibility/Fundamental Duties.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The Speaker conducts the proceedings of the:", "options": ["Supreme Court", "Lok Sabha", "Cabinet Secretariat", "Election Commission"], "correct_answer": 1, "explanation": "The Speaker presides over Lok Sabha sittings.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Coalition government is formed when:", "options": ["One party wins clear majority always", "No single party gets majority and parties join together", "Army rules", "Courts make laws"], "correct_answer": 1, "explanation": "Coalitions form when parties combine to secure a majority.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which document starts with 'We, the people of India'?", "options": ["IPC", "Preamble to the Constitution", "Indian Penal Code only", "State list"], "correct_answer": 1, "explanation": "The Preamble begins with 'We, the people of India'.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Urban local bodies help in:", "options": ["Foreign policy", "Local civic services like water, sanitation, roads", "Declaring war", "Printing currency"], "correct_answer": 1, "explanation": "Municipal bodies provide local services such as water supply, waste management, and roads.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "Which is true about equality before law?", "options": ["Only rich are equal", "All persons are equal before the law", "Laws apply only to villagers", "Judges are above all laws always"], "correct_answer": 1, "explanation": "Article 14 guarantees equality before law and equal protection of laws.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
  {"question_text": "The 74th Constitutional Amendment relates to:", "options": ["Panchayats", "Municipalities / urban local bodies", "Fundamental Duties", "Emergency provisions"], "correct_answer": 1, "explanation": "The 74th Amendment gave constitutional status to urban local bodies.", "difficulty": "easy", "exam_types": ["samacheer"], "source_type": "generated"},
];

const QUARANTINE = 'quiz:subject:_quarantine:samacheer-meta';
const KEYS = {
  geo: 'quiz:subject:geography:samacheer:class6',
  polity: 'quiz:subject:polity:samacheer:class6',
};

async function scrubKey(url, token, key) {
  const j = await redisFetch(url, token, '/lrange/' + encodeURIComponent(key) + '/0/-1');
  const raws = j.result || [];
  const keep = [];
  const junk = [];
  for (const raw of raws) {
    let q;
    try { q = JSON.parse(raw); } catch { q = { question_text: String(raw) }; }
    if (isMeta(q)) junk.push(typeof raw === 'string' ? raw : JSON.stringify(q));
    else keep.push(typeof raw === 'string' ? raw : JSON.stringify(q));
  }
  if (!junk.length) {
    return { key, before: raws.length, scrubbed: 0, afterKeep: keep.length, samples: [] };
  }
  // Quarantine then rewrite list
  const cmds = [];
  if (junk.length) cmds.push(['RPUSH', QUARANTINE, ...junk]);
  cmds.push(['DEL', key]);
  if (keep.length) cmds.push(['RPUSH', key, ...keep]);
  await pipeline(url, token, cmds);
  const samples = junk.slice(0, 5).map((raw) => {
    try { return JSON.parse(raw).question_text || JSON.parse(raw).question; } catch { return String(raw).slice(0, 120); }
  });
  return { key, before: raws.length, scrubbed: junk.length, afterKeep: keep.length, samples };
}

async function llen(url, token, key) {
  const j = await redisFetch(url, token, '/llen/' + encodeURIComponent(key));
  return j.result;
}

async function main() {
  const env = loadEnv();
  const url = env.EXPO_PUBLIC_UPSTASH_REDIS_REST_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.EXPO_PUBLIC_UPSTASH_REDIS_REST_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error('Missing Redis URL/TOKEN in .env');

  const before = {
    geo: await llen(url, token, KEYS.geo),
    polity: await llen(url, token, KEYS.polity),
    quarantine: await llen(url, token, QUARANTINE).catch(() => 0),
  };
  console.log('BEFORE', before);

  const scrubGeo = await scrubKey(url, token, KEYS.geo);
  const scrubPolity = await scrubKey(url, token, KEYS.polity);
  console.log('SCRUB geo', scrubGeo.scrubbed, 'polity', scrubPolity.scrubbed);

  const geoPack = dedupe(GEO_CLASS6);
  const polityPack = dedupe(POLITY_CLASS6);
  console.log('Packs geo', geoPack.length, 'polity', polityPack.length);

  const pushGeo = await safeRpush({ url, token, key: KEYS.geo, items: geoPack, mode: 'filter' });
  const pushPolity = await safeRpush({ url, token, key: KEYS.polity, items: polityPack, mode: 'filter' });
  console.log('PUSH geo', JSON.stringify({ kept: pushGeo.kept, rejected: pushGeo.rejected, pushed: pushGeo.pushed }));
  console.log('PUSH polity', JSON.stringify({ kept: pushPolity.kept, rejected: pushPolity.rejected, pushed: pushPolity.pushed }));

  const after = {
    geo: await llen(url, token, KEYS.geo),
    polity: await llen(url, token, KEYS.polity),
    quarantine: await llen(url, token, QUARANTINE),
  };
  console.log('AFTER', after);

  // sample confirm
  for (const key of [KEYS.geo, KEYS.polity]) {
    const s = await redisFetch(url, token, '/lrange/' + encodeURIComponent(key) + '/0/1');
    const first = (s.result || [])[0];
    try {
      const q = JSON.parse(first);
      console.log('SAMPLE', key, '->', (q.question_text || '').slice(0, 80), '|', q.source_type, '|', q.difficulty);
    } catch {
      console.log('SAMPLE', key, 'raw', String(first).slice(0, 80));
    }
  }

  const result = {
    at: new Date().toISOString(),
    focus: 'samacheer-class6-scrub-seed',
    before,
    scrub: { geo: scrubGeo, polity: scrubPolity },
    push: {
      geo: { total: pushGeo.total, kept: pushGeo.kept, rejected: pushGeo.rejected, pushed: pushGeo.pushed },
      polity: { total: pushPolity.total, kept: pushPolity.kept, rejected: pushPolity.rejected, pushed: pushPolity.pushed },
    },
    after,
    keys: KEYS,
    quarantine: QUARANTINE,
  };
  const outPath = 'C:/Users/ragul/agent-tools/mindwhite-audit/seed-result-samacheer-class6-2026-09-04.json';
  fs.writeFileSync(outPath, JSON.stringify(result, null, 2));
  console.log('Wrote', outPath);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
