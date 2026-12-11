const fs = require('fs');
const env = {};
for (const line of fs.readFileSync('C:/mindwhite/.env', 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([^#=]+)=(.*)$/);
  if (m) env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, '');
}
const url = env.EXPO_PUBLIC_UPSTASH_REDIS_REST_URL.replace(/\/$/, '');
const token = env.EXPO_PUBLIC_UPSTASH_REDIS_REST_TOKEN;
const PACKS = 
{
  "sports": [
    {
      "question_text": "Who captained India to the ICC Men's T20 World Cup 2024 title?",
      "options": [
        "Rohit Sharma",
        "Hardik Pandya",
        "Virat Kohli",
        "KL Rahul"
      ],
      "correct_answer": 0,
      "explanation": "Rohit Sharma captained India to the 2024 T20 World Cup win.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Where was the ICC Men's T20 World Cup 2024 final held?",
      "options": [
        "Kensington Oval, Barbados",
        "Lord's, London",
        "MCG, Melbourne",
        "Wankhede, Mumbai"
      ],
      "correct_answer": 0,
      "explanation": "India beat South Africa in the final at Kensington Oval, Barbados.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which Indian athlete won javelin gold at Tokyo Olympics 2020?",
      "options": [
        "Neeraj Chopra",
        "Annu Rani",
        "Shivpal Singh",
        "Devendra Jhajharia"
      ],
      "correct_answer": 0,
      "explanation": "Neeraj Chopra won India's first Olympic track-and-field gold in javelin at Tokyo 2020.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "At Paris Olympics 2024, Neeraj Chopra won:",
      "options": [
        "Gold",
        "Silver",
        "Bronze",
        "Did not qualify"
      ],
      "correct_answer": 1,
      "explanation": "Neeraj Chopra won silver in javelin at Paris 2024.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Who became the youngest undisputed world chess champion in 2024?",
      "options": [
        "D Gukesh",
        "R Praggnanandhaa",
        "Magnus Carlsen",
        "Fabiano Caruana"
      ],
      "correct_answer": 0,
      "explanation": "D Gukesh defeated Ding Liren to become World Chess Champion in 2024.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's men's hockey team finished where at Tokyo Olympics 2020?",
      "options": [
        "Gold",
        "Silver",
        "Bronze",
        "4th"
      ],
      "correct_answer": 2,
      "explanation": "India won bronze in men's hockey at Tokyo 2020, ending a long Olympic medal drought in the sport.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which city hosted the Asian Games 2023?",
      "options": [
        "Hangzhou",
        "Jakarta",
        "Doha",
        "Incheon"
      ],
      "correct_answer": 0,
      "explanation": "The 19th Asian Games were held in Hangzhou, China in 2023.",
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
      "explanation": "PV Sindhu is an Olympic medallist badminton player.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Arjuna Award is given for outstanding performance in:",
      "options": [
        "Sports",
        "Science",
        "Literature",
        "Cinema"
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
      "question_text": "Major Dhyan Chand Khel Ratna is India's:",
      "options": [
        "Highest sporting honour",
        "Highest civilian honour",
        "Gallantry award",
        "Literary award"
      ],
      "correct_answer": 0,
      "explanation": "Khel Ratna (renamed Major Dhyan Chand Khel Ratna) is the highest sporting honour.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which Indian won Olympic bronze in wrestling at Tokyo 2020?",
      "options": [
        "Bajrang Punia",
        "Sakshi Malik",
        "Sushil Kumar",
        "Yogeshwar Dutt"
      ],
      "correct_answer": 0,
      "explanation": "Bajrang Punia won bronze in freestyle wrestling at Tokyo 2020.",
      "difficulty": "medium",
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
        "Boxing",
        "Archery",
        "Shooting"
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
      "question_text": "Manu Bhaker won Olympic medals at Paris 2024 in:",
      "options": [
        "Shooting",
        "Archery",
        "Boxing",
        "Fencing"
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
      "question_text": "Which country hosted FIFA World Cup 2022?",
      "options": [
        "Qatar",
        "Russia",
        "Brazil",
        "USA"
      ],
      "correct_answer": 0,
      "explanation": "FIFA World Cup 2022 was hosted by Qatar.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The term 'Duckworth–Lewis–Stern' is used in:",
      "options": [
        "Cricket rain-affected matches",
        "Football offside",
        "Tennis tiebreaks",
        "Hockey penalty corners"
      ],
      "correct_answer": 0,
      "explanation": "DLS/DLS method revises targets in interrupted cricket matches.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Khelo India programme aims to:",
      "options": [
        "Promote sports at grassroots and identify talent",
        "Only fund IPL franchises",
        "Ban traditional sports",
        "Replace Olympics"
      ],
      "correct_answer": 0,
      "explanation": "Khelo India strengthens grassroots sports and talent identification.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's first individual Olympic gold was won by:",
      "options": [
        "Abhinav Bindra",
        "Leander Paes",
        "Karnam Malleswari",
        "Rajyavardhan Rathore"
      ],
      "correct_answer": 0,
      "explanation": "Abhinav Bindra won gold in 10m air rifle at Beijing 2008.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which Indian footballer is often called the 'Captain Fantastic' of Indian football history?",
      "options": [
        "Bhaichung Bhutia (among iconic captains/strikers)",
        "Sunil Chhetri only as goalkeeper",
        "Messi",
        "Ronaldo"
      ],
      "correct_answer": 0,
      "explanation": "Bhaichung Bhutia is an iconic Indian footballer; Sunil Chhetri later became all-time leading scorer.",
      "difficulty": "hard",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Sunil Chhetri is known for:",
      "options": [
        "Being India's all-time leading football goal scorer",
        "Olympic javelin",
        "Test cricket captaincy only",
        "Chess Olympiad"
      ],
      "correct_answer": 0,
      "explanation": "Sunil Chhetri is India's most prolific international football scorer.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Davis Cup is associated with:",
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
      "question_text": "Thomas Cup is a world championship in:",
      "options": [
        "Men's badminton teams",
        "Women's cricket",
        "Hockey",
        "Archery"
      ],
      "correct_answer": 0,
      "explanation": "Thomas Cup is the world men's team badminton championship.",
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
        "Men's tennis",
        "Mixed relay athletics",
        "Polo"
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
      "question_text": "Which Indian state is traditionally strong in kabaddi professionally (PKL franchises etc.)?",
      "options": [
        "Multiple states; Haryana and Tamil Nadu have strong kabaddi ecosystems",
        "Only Goa",
        "Only Sikkim",
        "Only Lakshadweep"
      ],
      "correct_answer": 0,
      "explanation": "Kabaddi has deep roots across India; Haryana and Tamil Nadu are among strong hubs.",
      "difficulty": "hard",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Paris Olympics 2024 opening ceremony was uniquely held along:",
      "options": [
        "River Seine",
        "Thames",
        "Hudson",
        "Yamuna"
      ],
      "correct_answer": 0,
      "explanation": "Paris 2024 opened with a ceremony along the Seine.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Lakshya Sen is associated with:",
      "options": [
        "Badminton",
        "Boxing",
        "Wrestling",
        "Shooting"
      ],
      "correct_answer": 0,
      "explanation": "Lakshya Sen is an Indian badminton player and Olympian.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Nikhat Zareen is a celebrated Indian:",
      "options": [
        "Boxer",
        "Archer",
        "Swimmer",
        "Gymnast"
      ],
      "correct_answer": 0,
      "explanation": "Nikhat Zareen is a world champion boxer from India.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Ranji Trophy is contested in:",
      "options": [
        "Indian domestic first-class cricket",
        "Football",
        "Hockey internationals only",
        "Kabaddi world cup"
      ],
      "correct_answer": 0,
      "explanation": "Ranji Trophy is India's premier domestic first-class cricket competition.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "IPL is organised by:",
      "options": [
        "BCCI",
        "ICC only",
        "IOA",
        "FIFA"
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
      "question_text": "Which Indian won Olympic bronze in badminton at Tokyo 2020?",
      "options": [
        "PV Sindhu",
        "Saina Nehwal",
        "Srikanth Kidambi",
        "Ashwini Ponnappa"
      ],
      "correct_answer": 0,
      "explanation": "PV Sindhu won bronze at Tokyo 2020 after silver at Rio 2016.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Saina Nehwal's Olympic medal at London 2012 was:",
      "options": [
        "Bronze",
        "Gold",
        "Silver",
        "None"
      ],
      "correct_answer": 0,
      "explanation": "Saina Nehwal won bronze in badminton at London 2012.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Hopman Cup (historically) mixed teams in:",
      "options": [
        "Tennis",
        "Badminton",
        "Table tennis",
        "Golf"
      ],
      "correct_answer": 0,
      "explanation": "Hopman Cup was a mixed-gender tennis team exhibition event.",
      "difficulty": "hard",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which sport uses the term 'pommel horse'?",
      "options": [
        "Gymnastics",
        "Equestrian only",
        "Polo",
        "Wrestling"
      ],
      "correct_answer": 0,
      "explanation": "Pommel horse is an artistic gymnastics apparatus.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's national sport is often popularly associated with:",
      "options": [
        "Hockey (historically regarded as national sport in popular usage)",
        "Cricket only by statute",
        "Kabaddi by UN charter",
        "Chess"
      ],
      "correct_answer": 0,
      "explanation": "Hockey has long been popularly regarded as India's national sport, though cricket dominates viewership.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The ICC Men's Cricket World Cup 2023 was hosted by:",
      "options": [
        "India",
        "England",
        "Australia",
        "South Africa"
      ],
      "correct_answer": 0,
      "explanation": "India hosted the 2023 ODI World Cup; Australia won the final at Ahmedabad.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Who captained Australia to the 2023 ODI World Cup title?",
      "options": [
        "Pat Cummins",
        "Steve Smith",
        "Aaron Finch",
        "Mitchell Starc"
      ],
      "correct_answer": 0,
      "explanation": "Pat Cummins captained Australia in the 2023 World Cup triumph.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Double Olympic medallist in shooting for India at Paris 2024 includes:",
      "options": [
        "Manu Bhaker",
        "Neeraj Chopra",
        "PV Sindhu",
        "Mary Kom"
      ],
      "correct_answer": 0,
      "explanation": "Manu Bhaker won two bronzes at Paris 2024.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Avinash Sable is known for which athletics event?",
      "options": [
        "Steeplechase",
        "Shot put",
        "Marathon walking only",
        "High jump"
      ],
      "correct_answer": 0,
      "explanation": "Avinash Sable is India's top 3000m steeplechase athlete.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Bharat Ratna awardee Sachin Tendulkar is associated with:",
      "options": [
        "Cricket",
        "Hockey",
        "Football",
        "Tennis"
      ],
      "correct_answer": 0,
      "explanation": "Sachin Tendulkar is a legendary cricketer and Bharat Ratna recipient.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Grand Slam tennis tournaments annually number:",
      "options": [
        "4",
        "2",
        "6",
        "8"
      ],
      "correct_answer": 0,
      "explanation": "Australian Open, French Open, Wimbledon and US Open form the four Grand Slams.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The term 'hat-trick' in cricket means:",
      "options": [
        "Three wickets in three consecutive balls",
        "Three sixes in an over only",
        "Scoring 100 runs",
        "Taking five catches"
      ],
      "correct_answer": 0,
      "explanation": "A hat-trick is three wickets in three successive legal deliveries.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Asian Para Games are for:",
      "options": [
        "Athletes with disabilities from Asian countries",
        "Only under-14 athletes",
        "Only winter sports",
        "Only chess"
      ],
      "correct_answer": 0,
      "explanation": "Asian Para Games are the Asian multi-sport event for para-athletes.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which Indian state hosts the annual Nehru Trophy Boat Race?",
      "options": [
        "Kerala",
        "Goa",
        "Odisha",
        "Assam"
      ],
      "correct_answer": 0,
      "explanation": "The Nehru Trophy Boat Race is held on Punnamada Lake in Kerala.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Kho-kho is:",
      "options": [
        "A traditional Indian tag sport",
        "A martial art from Japan",
        "A swimming stroke",
        "A cycling event"
      ],
      "correct_answer": 0,
      "explanation": "Kho-kho is an indigenous Indian sport now seeing professional leagues.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Olympics are held every:",
      "options": [
        "4 years",
        "2 years",
        "6 years",
        "Yearly"
      ],
      "correct_answer": 0,
      "explanation": "Summer Olympics occur every four years (with separate Winter Games cycle).",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "FIFA World Cup is held every:",
      "options": [
        "4 years",
        "2 years",
        "3 years",
        "5 years"
      ],
      "correct_answer": 0,
      "explanation": "The FIFA World Cup is staged every four years.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Indian Olympic Association (IOA) is the:",
      "options": [
        "National Olympic Committee of India",
        "Cricket board",
        "Football world body",
        "UN sports wing"
      ],
      "correct_answer": 0,
      "explanation": "IOA is India's National Olympic Committee.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Deepika Kumari is associated with:",
      "options": [
        "Archery",
        "Shooting",
        "Boxing",
        "Weightlifting"
      ],
      "correct_answer": 0,
      "explanation": "Deepika Kumari is a leading Indian archer.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Mary Kom is a celebrated Indian:",
      "options": [
        "Boxer",
        "Wrestler",
        "Sprinter",
        "Swimmer"
      ],
      "correct_answer": 0,
      "explanation": "Mary Kom is a multiple world champion boxer and Olympic medallist.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The term 'LBW' belongs to:",
      "options": [
        "Cricket",
        "Hockey",
        "Football",
        "Tennis"
      ],
      "correct_answer": 0,
      "explanation": "Leg Before Wicket is a cricket dismissal mode.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which city hosted Commonwealth Games 2022?",
      "options": [
        "Birmingham",
        "Glasgow",
        "Delhi",
        "Gold Coast"
      ],
      "correct_answer": 0,
      "explanation": "Birmingham hosted the 2022 Commonwealth Games.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Hima Das is known as:",
      "options": [
        "Sprint athlete (400m)",
        "Shooter",
        "Boxer",
        "Chess GM"
      ],
      "correct_answer": 0,
      "explanation": "Hima Das is an Indian sprinter, especially noted in 400m.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Dronacharya Award is given to:",
      "options": [
        "Coaches",
        "Players only",
        "Umpires only",
        "Sports journalists only"
      ],
      "correct_answer": 0,
      "explanation": "Dronacharya Award honours outstanding coaches in sports.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Pro Kabaddi League is a professional league for:",
      "options": [
        "Kabaddi",
        "Kho-kho only",
        "Wrestling only",
        "Hockey only"
      ],
      "correct_answer": 0,
      "explanation": "PKL is India's professional kabaddi league.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which Indian GP motorsport event returned in recent years discussions for Formula One?",
      "options": [
        "Indian Grand Prix historically at Buddh International Circuit",
        "Monaco GP moved to Delhi",
        "Le Mans in Mumbai annually",
        "Indy 500 in Chennai"
      ],
      "correct_answer": 0,
      "explanation": "India hosted F1 at Buddh International Circuit; return bids appear in sports business news.",
      "difficulty": "hard",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "R Praggnanandhaa is a top Indian:",
      "options": [
        "Chess grandmaster",
        "Olympic diver",
        "Para shooter",
        "Wrestler"
      ],
      "correct_answer": 0,
      "explanation": "Praggnanandhaa is a leading Indian chess grandmaster.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Champions Trophy in cricket is organised by:",
      "options": [
        "ICC",
        "BCCI only",
        "PCB only",
        "FIFA"
      ],
      "correct_answer": 0,
      "explanation": "ICC Champions Trophy is an ICC limited-overs event.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "A 'maiden over' in cricket means:",
      "options": [
        "An over with no runs conceded",
        "An over with a wicket only",
        "Six balls of no-balls",
        "Powerplay over"
      ],
      "correct_answer": 0,
      "explanation": "A maiden over concedes zero runs from the bat (byes/leg-byes rules aside in scoring nuance).",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which sport uses a shuttlecock?",
      "options": [
        "Badminton",
        "Tennis",
        "Squash",
        "Table tennis"
      ],
      "correct_answer": 0,
      "explanation": "Badminton is played with a shuttlecock.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Table tennis is also commonly called:",
      "options": [
        "Ping-pong",
        "Racquetball",
        "Pelota",
        "Jai alai"
      ],
      "correct_answer": 0,
      "explanation": "Ping-pong is the popular name for table tennis.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Olympic motto 'Citius, Altius, Fortius' means:",
      "options": [
        "Faster, Higher, Stronger",
        "Peace, Unity, Sport",
        "Mind, Body, Soul",
        "One world, one dream"
      ],
      "correct_answer": 0,
      "explanation": "Citius, Altius, Fortius translates to Faster, Higher, Stronger.",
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
      "question_text": "Chandrayaan-3 soft-landed on the Moon in which month of 2023?",
      "options": [
        "August",
        "July",
        "September",
        "November"
      ],
      "correct_answer": 0,
      "explanation": "Vikram lander soft-landed on 23 August 2023 near the lunar south pole.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Aditya-L1 is India's mission to study the:",
      "options": [
        "Sun",
        "Mars",
        "Venus",
        "Jupiter"
      ],
      "correct_answer": 0,
      "explanation": "Aditya-L1 is a solar observatory at the Sun–Earth L1 point.",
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
        "Only lunar sample return",
        "Mars helicopter",
        "Asteroid mining"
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
      "question_text": "NavIC is India's:",
      "options": [
        "Regional satellite navigation system",
        "Weather satellite only",
        "Mars orbiter",
        "Nuclear doctrine"
      ],
      "correct_answer": 0,
      "explanation": "Navigation with Indian Constellation (NavIC) provides regional PNT services.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "SSLV stands for:",
      "options": [
        "Small Satellite Launch Vehicle",
        "Super Sonic Launch Vehicle",
        "Solar Station Lunar Vehicle",
        "Space Station Logistics Vehicle"
      ],
      "correct_answer": 0,
      "explanation": "SSLV is ISRO's small satellite launch vehicle.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's first solar mission spacecraft is:",
      "options": [
        "Aditya-L1",
        "Chandrayaan-2",
        "Astrosat only",
        "RISAT-1"
      ],
      "correct_answer": 0,
      "explanation": "Aditya-L1 is India's dedicated solar mission.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "UPI is a product of India's digital public infrastructure led with:",
      "options": [
        "NPCI",
        "ISRO",
        "DRDO",
        "ICAR"
      ],
      "correct_answer": 0,
      "explanation": "Unified Payments Interface is operated by the National Payments Corporation of India.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "5G services in India were initially launched commercially around:",
      "options": [
        "2022",
        "2018",
        "2015",
        "2025 only"
      ],
      "correct_answer": 0,
      "explanation": "India began commercial 5G rollout in 2022.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The James Webb Space Telescope primarily observes in:",
      "options": [
        "Infrared",
        "Only radio",
        "Only X-ray",
        "Only ultraviolet visible forever"
      ],
      "correct_answer": 0,
      "explanation": "JWST is optimised for infrared astronomy.",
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
        "Weather modification",
        "Quantum entanglement only",
        "Nuclear fusion ignition"
      ],
      "correct_answer": 0,
      "explanation": "CRISPR-Cas systems enable targeted gene editing.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PARAM series in India refers to:",
      "options": [
        "Supercomputers",
        "Missiles only",
        "Satellites only",
        "Submarines"
      ],
      "correct_answer": 0,
      "explanation": "PARAM is a line of Indian supercomputers.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "NISAR is a joint Earth-observation mission involving India and:",
      "options": [
        "NASA (USA)",
        "ESA only",
        "Roscosmos only",
        "CNSA only"
      ],
      "correct_answer": 0,
      "explanation": "NISAR is a NASA–ISRO synthetic aperture radar mission.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "COVID-19 vaccines Covaxin and Covishield were widely used in India; Covaxin was developed with:",
      "options": [
        "Bharat Biotech (with ICMR/NIV association)",
        "Only Pfizer US plant in India",
        "Only Moderna",
        "Only Sinovac branding"
      ],
      "correct_answer": 0,
      "explanation": "Covaxin was developed by Bharat Biotech in collaboration with ICMR-NIV.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's National Quantum Mission supports research in:",
      "options": [
        "Quantum computing, communication and sensing",
        "Only classical CPUs",
        "Only diesel engines",
        "Only Ayurveda"
      ],
      "correct_answer": 0,
      "explanation": "NQM funds quantum science and technology development.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "AstroSat is India's:",
      "options": [
        "Multi-wavelength space observatory",
        "Lunar lander",
        "Navigation satellite only",
        "Weather balloon"
      ],
      "correct_answer": 0,
      "explanation": "AstroSat observes the universe across multiple wavelengths.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The term 'semiconductor fab' refers to:",
      "options": [
        "A factory that fabricates semiconductor chips",
        "A textile mill",
        "A grain silo",
        "A rocket nozzle"
      ],
      "correct_answer": 0,
      "explanation": "Fabs manufacture integrated circuits on silicon wafers.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Account Aggregator framework in India helps:",
      "options": [
        "Consent-based sharing of financial data",
        "Launch satellites",
        "Edit DNA",
        "Forecast earthquakes"
      ],
      "correct_answer": 0,
      "explanation": "AA enables secure, consented financial data sharing.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "DigiLocker provides:",
      "options": [
        "Digital document storage linked to Aadhaar ecosystem",
        "Only cryptocurrency wallets",
        "Only VPN services",
        "Only gaming IDs"
      ],
      "correct_answer": 0,
      "explanation": "DigiLocker is a digital locker for authentic documents.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Chandrayaan-2's orbiter continues to:",
      "options": [
        "Map and study the Moon from orbit",
        "Land humans on Mars",
        "Power UPI",
        "Run 5G base stations"
      ],
      "correct_answer": 0,
      "explanation": "Chandrayaan-2 orbiter remains a valuable lunar science asset.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PSLV is known as ISRO's:",
      "options": [
        "Workhorse launch vehicle for many satellites",
        "Only human-rated crew capsule",
        "Nuclear submarine",
        "IIT entrance exam"
      ],
      "correct_answer": 0,
      "explanation": "Polar Satellite Launch Vehicle has launched numerous ISRO and commercial missions.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "LVM3 (formerly GSLV Mk III) is used for:",
      "options": [
        "Heavier payloads including Chandrayaan-3 launch",
        "Only sounding rockets",
        "Only drones",
        "Only weather balloons"
      ],
      "correct_answer": 0,
      "explanation": "LVM3 launched Chandrayaan-3 and is ISRO's heavy-lift vehicle.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's first dedicated multi-wavelength space observatory is:",
      "options": [
        "AstroSat",
        "Hubble",
        "JWST",
        "Kepler"
      ],
      "correct_answer": 0,
      "explanation": "AstroSat is India's first dedicated astronomy satellite.",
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
        "World War I",
        "Green Revolution 1960s",
        "Y2K"
      ],
      "correct_answer": 0,
      "explanation": "mRNA vaccines (e.g., Pfizer-BioNTech, Moderna) were widely deployed against COVID-19.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Artemis programme is led primarily by:",
      "options": [
        "NASA for lunar exploration with partners",
        "ISRO alone",
        "FIFA",
        "WHO"
      ],
      "correct_answer": 0,
      "explanation": "Artemis is NASA's programme to return humans to the Moon, with international partners.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "EOS series satellites from ISRO are mainly for:",
      "options": [
        "Earth observation",
        "Only navigation",
        "Only crewed flight",
        "Only interstellar probes"
      ],
      "correct_answer": 0,
      "explanation": "Earth Observation Satellites (EOS) support imaging and remote sensing.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Aadhaar is issued by:",
      "options": [
        "UIDAI",
        "RBI",
        "SEBI",
        "ISRO"
      ],
      "correct_answer": 0,
      "explanation": "Unique Identification Authority of India issues Aadhaar.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's semiconductor push includes the India Semiconductor Mission under:",
      "options": [
        "MeitY ecosystem",
        "Only Ministry of Culture",
        "Only Sports Authority",
        "Only Railway Board"
      ],
      "correct_answer": 0,
      "explanation": "ISM operates under the electronics/IT ministry ecosystem to build chip capacity.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "3D printing is also called:",
      "options": [
        "Additive manufacturing",
        "Subtractive only milling",
        "Cold welding only",
        "Vacuum casting only"
      ],
      "correct_answer": 0,
      "explanation": "Additive manufacturing builds objects layer by layer.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "LiDAR is commonly used for:",
      "options": [
        "Remote sensing and mapping with laser pulses",
        "Only cooking",
        "Only radio FM",
        "Only chess engines"
      ],
      "correct_answer": 0,
      "explanation": "LiDAR measures distances with laser light for high-resolution maps.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The square kilometre array (SKA) project relates to:",
      "options": [
        "Radio astronomy",
        "Particle colliders only",
        "Nuclear reactors",
        "Submarines"
      ],
      "correct_answer": 0,
      "explanation": "SKA is a major international radio telescope project.",
      "difficulty": "hard",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's first privately developed rocket launch milestones are associated with firms like:",
      "options": [
        "Skyroot and other space startups",
        "Only Indian Railways",
        "Only FCI",
        "Only NABARD"
      ],
      "correct_answer": 0,
      "explanation": "Private Indian space startups have achieved suborbital/orbital milestones under IN-SPACe.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "IN-SPACe is:",
      "options": [
        "The regulator/promoter interface for non-governmental space activities in India",
        "A cricket league",
        "A vaccine",
        "A river project"
      ],
      "correct_answer": 0,
      "explanation": "Indian National Space Promotion and Authorization Center facilitates private space sector.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "ChatGPT-style systems are examples of:",
      "options": [
        "Large language models (generative AI)",
        "Only rule-based calculators",
        "Only GPS chips",
        "Only diesel engines"
      ],
      "correct_answer": 0,
      "explanation": "LLMs generate text using large-scale neural networks.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "IndiaAI / national AI initiatives aim to:",
      "options": [
        "Democratise AI compute, datasets and startups",
        "Ban all AI research",
        "Replace the Constitution",
        "End STEM education"
      ],
      "correct_answer": 0,
      "explanation": "National AI programmes focus on compute access, datasets, and responsible AI.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "X-ray astronomy satellites detect:",
      "options": [
        "High-energy electromagnetic radiation from cosmic sources",
        "Only ocean salinity",
        "Only soil nitrogen",
        "Only radio FM ads"
      ],
      "correct_answer": 0,
      "explanation": "X-ray telescopes study energetic cosmic phenomena.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Reusable launch vehicle technology aims to:",
      "options": [
        "Reduce cost of access to space",
        "Increase single-use waste",
        "Ban satellites",
        "Replace aviation fuel with coal"
      ],
      "correct_answer": 0,
      "explanation": "Reusability lowers launch costs by recovering stages.",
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
        "ISRO SHAR only",
        "NASA JPL only",
        "BARC swimming pool"
      ],
      "correct_answer": 0,
      "explanation": "The Higgs boson discovery (2012) was at the Large Hadron Collider, CERN.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Graphene is:",
      "options": [
        "A single layer of carbon atoms with remarkable properties",
        "A type of steel only",
        "A plastic polymer from PVC only",
        "A radioactive isotope of uranium"
      ],
      "correct_answer": 0,
      "explanation": "Graphene is a 2D carbon allotrope with exceptional strength and conductivity.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Electric vehicles store energy primarily in:",
      "options": [
        "Rechargeable batteries",
        "Petrol tanks only",
        "Flywheels only forever",
        "Coal bunkers"
      ],
      "correct_answer": 0,
      "explanation": "EVs typically use lithium-ion or similar rechargeable battery packs.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Green hydrogen is produced using:",
      "options": [
        "Electrolysis powered by renewable energy",
        "Only coal gasification without CCS",
        "Only natural gas with high emissions forever",
        "Only diesel reformers"
      ],
      "correct_answer": 0,
      "explanation": "Green hydrogen uses renewables-powered electrolysis of water.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Internet of Things (IoT) refers to:",
      "options": [
        "Networked physical devices exchanging data",
        "Only social media apps",
        "Only underwater cables without devices",
        "Only mainframe batch jobs"
      ],
      "correct_answer": 0,
      "explanation": "IoT connects sensors and devices for data-driven automation.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Cloud computing provides:",
      "options": [
        "On-demand remote computing resources",
        "Only local floppy disks",
        "Only analog telephone exchanges",
        "Only mechanical calculators"
      ],
      "correct_answer": 0,
      "explanation": "Cloud offers scalable compute/storage over the internet.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Blockchain's core idea is:",
      "options": [
        "Distributed immutable ledgers",
        "Central paper ledgers only",
        "Only facial recognition",
        "Only weather models"
      ],
      "correct_answer": 0,
      "explanation": "Blockchains maintain shared tamper-evident transaction records.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "DNA stores genetic information using bases:",
      "options": [
        "A, T, G, C",
        "Only X, Y, Z",
        "Only 0 and 1 forever without biology",
        "Only amino acids as letters A–Z"
      ],
      "correct_answer": 0,
      "explanation": "Adenine, thymine, guanine and cytosine encode DNA information.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Photosynthesis primarily occurs in which organelle?",
      "options": [
        "Chloroplast",
        "Mitochondrion only",
        "Ribosome only",
        "Golgi only"
      ],
      "correct_answer": 0,
      "explanation": "Chloroplasts contain chlorophyll for photosynthesis.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The speed of light in vacuum is approximately:",
      "options": [
        "3 × 10^8 m/s",
        "3 × 10^5 m/s",
        "3 × 10^3 m/s",
        "3 m/s"
      ],
      "correct_answer": 0,
      "explanation": "c ≈ 3 × 10^8 metres per second.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's nuclear power programme is associated with institutions like:",
      "options": [
        "NPCIL / DAE ecosystem",
        "Only BCCI",
        "Only ICC",
        "Only FIH"
      ],
      "correct_answer": 0,
      "explanation": "Nuclear Power Corporation of India and Department of Atomic Energy lead civil nuclear power.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "An exoplanet is:",
      "options": [
        "A planet orbiting a star other than the Sun",
        "A moon of Earth",
        "An asteroid belt synonym",
        "A comet tail"
      ],
      "correct_answer": 0,
      "explanation": "Exoplanets orbit stars beyond our Solar System.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The ozone layer protects life by absorbing:",
      "options": [
        "Harmful ultraviolet radiation",
        "All visible light",
        "Only radio waves",
        "Only microwaves from ovens"
      ],
      "correct_answer": 0,
      "explanation": "Stratospheric ozone absorbs much of the Sun's UV-B radiation.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "GPS was originally developed by:",
      "options": [
        "United States",
        "India only",
        "Brazil only",
        "Egypt only"
      ],
      "correct_answer": 0,
      "explanation": "GPS is operated by the United States; NavIC is India's regional system.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "A black hole is characterised by:",
      "options": [
        "An event horizon beyond which light cannot escape",
        "Unlimited white light emission only",
        "Zero mass",
        "Being a type of white dwarf planet"
      ],
      "correct_answer": 0,
      "explanation": "Black holes have escape velocity exceeding the speed of light inside the event horizon.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Large Hadron Collider is located at:",
      "options": [
        "CERN (Switzerland–France border)",
        "ISRO Sriharikota",
        "NASA Houston only",
        "BARC Trombay football field"
      ],
      "correct_answer": 0,
      "explanation": "LHC is at CERN near Geneva.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Stem cells are important because they can:",
      "options": [
        "Differentiate into specialised cell types",
        "Only store fat forever",
        "Only conduct electricity like copper",
        "Only form tooth enamel in rocks"
      ],
      "correct_answer": 0,
      "explanation": "Stem cells can self-renew and differentiate.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "India's first Moon mission was:",
      "options": [
        "Chandrayaan-1",
        "Chandrayaan-3",
        "Mangalyaan",
        "Aditya-L1"
      ],
      "correct_answer": 0,
      "explanation": "Chandrayaan-1 (2008) was India's first lunar mission.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Mangalyaan refers to:",
      "options": [
        "India's Mars Orbiter Mission",
        "Venus orbiter",
        "Solar sail only",
        "Deep-sea submarine"
      ],
      "correct_answer": 0,
      "explanation": "MOM/Mangalyaan made India a Mars orbiter nation at low cost.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    }
  ],
  "tn-events": [
    {
      "question_text": "Who is the Chief Minister of Tamil Nadu (as of 2024–26 tenure context)?",
      "options": [
        "M.K. Stalin",
        "Edappadi Palaniswami",
        "O. Panneerselvam",
        "J. Jayalalithaa"
      ],
      "correct_answer": 0,
      "explanation": "M.K. Stalin of the DMK has been Chief Minister of Tamil Nadu since 2021.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc",
        "upsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Kalaignar Magalir Urimai Thogai scheme provides monthly assistance primarily to:",
      "options": [
        "Eligible women heads of family in Tamil Nadu",
        "Only male senior citizens",
        "Only central government employees",
        "Only foreign tourists"
      ],
      "correct_answer": 0,
      "explanation": "It is a TN flagship women-centric monthly assistance scheme.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc",
        "upsc"
      ]
    },
    {
      "question_text": "Marina Beach is located in:",
      "options": [
        "Chennai",
        "Madurai",
        "Coimbatore",
        "Salem"
      ],
      "correct_answer": 0,
      "explanation": "Marina Beach is a landmark of Chennai.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Meenakshi Amman Temple is in:",
      "options": [
        "Madurai",
        "Chennai",
        "Tiruchi",
        "Vellore"
      ],
      "correct_answer": 0,
      "explanation": "The historic Meenakshi temple is in Madurai.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Jallikattu is associated with which Tamil festival season?",
      "options": [
        "Pongal / Mattu Pongal traditions",
        "Onam only",
        "Bihu only",
        "Lohri only"
      ],
      "correct_answer": 0,
      "explanation": "Jallikattu is linked to the Pongal festivities in Tamil Nadu.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc",
        "upsc"
      ]
    },
    {
      "question_text": "The Cauvery water dispute primarily involves Tamil Nadu and:",
      "options": [
        "Karnataka (among basin states)",
        "Punjab only",
        "Rajasthan only",
        "Gujarat only"
      ],
      "correct_answer": 0,
      "explanation": "Cauvery is an inter-state river dispute involving Karnataka, Tamil Nadu and others.",
      "difficulty": "medium",
      "exam_types": [
        "tnpsc",
        "upsc"
      ]
    },
    {
      "question_text": "Kanchipuram is traditionally famous for:",
      "options": [
        "Silk sarees",
        "Shipbuilding only",
        "Coffee estates only",
        "Tea auctions only"
      ],
      "correct_answer": 0,
      "explanation": "Kanchipuram silk is renowned worldwide.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which is the capital of Tamil Nadu?",
      "options": [
        "Chennai",
        "Madurai",
        "Coimbatore",
        "Tirunelveli"
      ],
      "correct_answer": 0,
      "explanation": "Chennai is the capital city of Tamil Nadu.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Bharatidasan and Subramania Bharati are celebrated figures in:",
      "options": [
        "Tamil literature",
        "Only cricket commentary",
        "Only nuclear physics",
        "Only painting in Europe"
      ],
      "correct_answer": 0,
      "explanation": "Both are iconic names in modern Tamil literary history.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc"
      ]
    },
    {
      "question_text": "The Mullaperiyar dam issue involves Tamil Nadu and:",
      "options": [
        "Kerala",
        "Andhra Pradesh",
        "Odisha",
        "Sikkim"
      ],
      "correct_answer": 0,
      "explanation": "Mullaperiyar is a long-running issue between Kerala and Tamil Nadu.",
      "difficulty": "medium",
      "exam_types": [
        "tnpsc",
        "upsc"
      ]
    },
    {
      "question_text": "Coimbatore is often called:",
      "options": [
        "Manchester of South India (textile hub)",
        "Silicon Valley of India",
        "Pink City",
        "Garden City only historically for Jaipur"
      ],
      "correct_answer": 0,
      "explanation": "Coimbatore's textile industry earned it that nickname.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Tiruchirappalli is situated on the banks of which river?",
      "options": [
        "Cauvery",
        "Ganga",
        "Yamuna",
        "Narmada"
      ],
      "correct_answer": 0,
      "explanation": "Tiruchi lies on the Cauvery.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc"
      ]
    },
    {
      "question_text": "Rameswaram is located in which district region of Tamil Nadu?",
      "options": [
        "Ramanathapuram area / Pamban island region",
        "Nilgiris",
        "Krishnagiri only",
        "Ariyalur only"
      ],
      "correct_answer": 0,
      "explanation": "Rameswaram is on Pamban Island in Ramanathapuram district.",
      "difficulty": "medium",
      "exam_types": [
        "tnpsc"
      ]
    },
    {
      "question_text": "The classical dance form Bharatanatyam originated in:",
      "options": [
        "Tamil Nadu",
        "Punjab",
        "Assam",
        "Gujarat"
      ],
      "correct_answer": 0,
      "explanation": "Bharatanatyam has roots in Tamil Nadu temple traditions.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc",
        "ssc",
        "upsc"
      ]
    },
    {
      "question_text": "Which port is a major harbour of Tamil Nadu?",
      "options": [
        "Chennai Port / Ennore (Kamarajar) among major ports",
        "Kandla only",
        "Paradip only",
        "Mormugao only"
      ],
      "correct_answer": 0,
      "explanation": "Chennai and Kamarajar (Ennore) are major TN ports.",
      "difficulty": "medium",
      "exam_types": [
        "tnpsc"
      ]
    },
    {
      "question_text": "Nilgiris district is known for:",
      "options": [
        "Hill stations and tea",
        "Thar desert",
        "Sundarbans mangrove only",
        "Rann of Kutch"
      ],
      "correct_answer": 0,
      "explanation": "The Nilgiris are famous for hills and tea plantations.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc"
      ]
    },
    {
      "question_text": "The statue of Thiruvalluvar at Kanyakumari commemorates:",
      "options": [
        "The Tamil poet-saint of the Tirukkural",
        "A Mughal emperor",
        "A British viceroy",
        "A Greek philosopher"
      ],
      "correct_answer": 0,
      "explanation": "Thiruvalluvar authored the Tirukkural.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc",
        "upsc"
      ]
    },
    {
      "question_text": "Madurai is historically associated with:",
      "options": [
        "Sangam literature and the Pandya capital",
        "Only Harappan docks",
        "Only Mauryan tax offices",
        "Only Portuguese factories in Goa"
      ],
      "correct_answer": 0,
      "explanation": "Madurai was a major centre of Sangam-era Pandya power.",
      "difficulty": "medium",
      "exam_types": [
        "tnpsc",
        "upsc"
      ]
    },
    {
      "question_text": "Which airport serves Chennai?",
      "options": [
        "Chennai International Airport (Meenambakkam/Tirusulam)",
        "Kempegowda only",
        "IGI only",
        "CSIA Mumbai only"
      ],
      "correct_answer": 0,
      "explanation": "Chennai International Airport is TN's busiest.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc"
      ]
    },
    {
      "question_text": "Tamil Nadu's legislative assembly sits in:",
      "options": [
        "Chennai",
        "Madurai",
        "Coimbatore",
        "Hosur"
      ],
      "correct_answer": 0,
      "explanation": "The TN Legislative Assembly is in Chennai.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc"
      ]
    },
    {
      "question_text": "The festival of Pongal is primarily a:",
      "options": [
        "Harvest festival of Tamil Nadu",
        "North Indian Holi synonym only",
        "Buddhist lantern festival of Japan",
        "Christmas octave"
      ],
      "correct_answer": 0,
      "explanation": "Pongal thanks the Sun and celebrates the harvest.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Hogenakkal falls are on which river?",
      "options": [
        "Cauvery",
        "Krishna",
        "Godavari",
        "Mahanadi"
      ],
      "correct_answer": 0,
      "explanation": "Hogenakkal is on the Cauvery near the TN–Karnataka border region.",
      "difficulty": "medium",
      "exam_types": [
        "tnpsc"
      ]
    },
    {
      "question_text": "Which city is a major automotive manufacturing hub in Tamil Nadu?",
      "options": [
        "Chennai region (Detroit of India nickname)",
        "Shimla",
        "Shillong",
        "Leh"
      ],
      "correct_answer": 0,
      "explanation": "Chennai's auto corridor is a major manufacturing cluster.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc",
        "upsc"
      ]
    },
    {
      "question_text": "The Chola bronze tradition is most associated with which region?",
      "options": [
        "Thanjavur / Chola heartland",
        "Ladakh",
        "Kutch only",
        "Konkan only"
      ],
      "correct_answer": 0,
      "explanation": "Chola bronzes from the Kaveri delta are world-famous.",
      "difficulty": "medium",
      "exam_types": [
        "tnpsc",
        "upsc"
      ]
    },
    {
      "question_text": "V.O. Chidambaram Pillai is remembered for:",
      "options": [
        "Swadeshi steam navigation and freedom struggle",
        "Only composing Carnatic music",
        "Only building IITs",
        "Only inventing UPI"
      ],
      "correct_answer": 0,
      "explanation": "VOC launched Swadeshi Steam Navigation Company against colonial monopoly.",
      "difficulty": "medium",
      "exam_types": [
        "tnpsc"
      ]
    },
    {
      "question_text": "Kanyakumari is unique as:",
      "options": [
        "Southern tip of mainland India meeting three seas",
        "Northernmost Indian town",
        "Only desert district of TN",
        "Capital of Kerala"
      ],
      "correct_answer": 0,
      "explanation": "Kanyakumari is the mainland's southern tip.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The language Tamil is listed in which Schedule of the Constitution?",
      "options": [
        "Eighth Schedule",
        "Tenth Schedule",
        "Seventh Schedule List III only as optional",
        "Preamble only"
      ],
      "correct_answer": 0,
      "explanation": "Tamil is among the Eighth Schedule languages and is also a classical language.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc",
        "upsc"
      ]
    },
    {
      "question_text": "Srirangam is famous for:",
      "options": [
        "Ranganathaswamy Temple",
        "Only a nuclear plant",
        "Only an IPL stadium",
        "Only a spaceport"
      ],
      "correct_answer": 0,
      "explanation": "Srirangam hosts a major Vaishnavite temple complex.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc"
      ]
    },
    {
      "question_text": "Tuticorin (Thoothukudi) is known for:",
      "options": [
        "Port and pearl/fishing heritage",
        "Only Himalayan skiing",
        "Only tea auctions of Assam",
        "Only desert tourism"
      ],
      "correct_answer": 0,
      "explanation": "Thoothukudi is a historic port city.",
      "difficulty": "medium",
      "exam_types": [
        "tnpsc"
      ]
    },
    {
      "question_text": "The Vaigai river is associated with which city?",
      "options": [
        "Madurai",
        "Coimbatore",
        "Vellore",
        "Erode"
      ],
      "correct_answer": 0,
      "explanation": "The Vaigai flows through Madurai.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc"
      ]
    },
    {
      "question_text": "Tamil Nadu shares a border with:",
      "options": [
        "Kerala, Karnataka, Andhra Pradesh and Puducherry (and sea)",
        "Only Rajasthan",
        "Only Punjab and Haryana",
        "Only West Bengal"
      ],
      "correct_answer": 0,
      "explanation": "TN borders Kerala, Karnataka, Andhra Pradesh and Puducherry, plus the Bay of Bengal.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Ooty (Udhagamandalam) is in:",
      "options": [
        "Nilgiris",
        "Ramanathapuram",
        "Nagapattinam",
        "Ariyalur"
      ],
      "correct_answer": 0,
      "explanation": "Ooty is the headquarters of Nilgiris district.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc"
      ]
    },
    {
      "question_text": "The Chennai Metro is an example of:",
      "options": [
        "Urban mass transit in Tamil Nadu's capital",
        "Only a freight corridor to Delhi",
        "Only a river ferry",
        "Only a ropeway in Himalayas"
      ],
      "correct_answer": 0,
      "explanation": "Chennai Metro Rail serves the capital region.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc"
      ]
    },
    {
      "question_text": "Which wildlife sanctuary/park is in the Western Ghats of Tamil Nadu?",
      "options": [
        "Mudumalai (among others)",
        "Ranthambore only",
        "Kaziranga only",
        "Gir only"
      ],
      "correct_answer": 0,
      "explanation": "Mudumalai is a major TN Western Ghats protected area.",
      "difficulty": "medium",
      "exam_types": [
        "tnpsc"
      ]
    },
    {
      "question_text": "The ancient port of Poompuhar is linked to:",
      "options": [
        "Sangam-era Chola maritime trade",
        "Only Portuguese Goa",
        "Only Indus Harappa dockyard myth without TN link",
        "Only modern Kandla"
      ],
      "correct_answer": 0,
      "explanation": "Poompuhar (Kaveripattinam) was a celebrated Sangam port.",
      "difficulty": "hard",
      "exam_types": [
        "tnpsc",
        "upsc"
      ]
    },
    {
      "question_text": "AMMA canteens / similar TN food schemes are examples of:",
      "options": [
        "State welfare food subsidy initiatives",
        "Only central GST councils",
        "Only IMF programmes",
        "Only private Michelin guides"
      ],
      "correct_answer": 0,
      "explanation": "Tamil Nadu has pioneered low-cost meal canteens as welfare policy.",
      "difficulty": "medium",
      "exam_types": [
        "tnpsc"
      ]
    },
    {
      "question_text": "The temple town of Chidambaram is famous for:",
      "options": [
        "Nataraja Temple",
        "Only a cricket stadium",
        "Only a rocket launch pad",
        "Only a diamond mine"
      ],
      "correct_answer": 0,
      "explanation": "Chidambaram's Nataraja temple is a Shaivite centre.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc"
      ]
    },
    {
      "question_text": "Tiruppur is a major hub for:",
      "options": [
        "Knitwear / garment exports",
        "Only shipbreaking",
        "Only coal mining",
        "Only software parks of Noida"
      ],
      "correct_answer": 0,
      "explanation": "Tiruppur is a leading knitwear export cluster.",
      "difficulty": "easy",
      "exam_types": [
        "tnpsc",
        "upsc"
      ]
    },
    {
      "question_text": "The East Coast Road (ECR) connects Chennai mainly towards:",
      "options": [
        "Puducherry / southern coastal towns",
        "Bengaluru via Hosur only",
        "Coimbatore via Palakkad only",
        "Madurai via Trichy only as NH44 synonym"
      ],
      "correct_answer": 0,
      "explanation": "ECR is the scenic coastal route south of Chennai.",
      "difficulty": "medium",
      "exam_types": [
        "tnpsc"
      ]
    },
    {
      "question_text": "Which dam is a major Cauvery structure relevant to TN irrigation debates?",
      "options": [
        "Mettur Dam (Stanley Reservoir)",
        "Bhakra Nangal only",
        "Hirakud only",
        "Tehri only"
      ],
      "correct_answer": 0,
      "explanation": "Mettur Dam is critical for TN's Cauvery irrigation.",
      "difficulty": "medium",
      "exam_types": [
        "tnpsc"
      ]
    }
  ],
  "awards-honours": [
    {
      "question_text": "Who among the following is a Bharat Ratna recipient and 'Nightingale of India'?",
      "options": [
        "Lata Mangeshkar",
        "Asha Bhosle only never awarded",
        "Only a sports coach",
        "Only a foreign head of state"
      ],
      "correct_answer": 0,
      "explanation": "Lata Mangeshkar received the Bharat Ratna in 2001.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Nobel Prize in Economics is officially known as a prize in memory of:",
      "options": [
        "Alfred Nobel administered with Sveriges Riksbank prize",
        "Only RBI Governor award",
        "Only Padma system",
        "Only Booker"
      ],
      "correct_answer": 0,
      "explanation": "The economics prize is the Sveriges Riksbank Prize in Memory of Alfred Nobel.",
      "difficulty": "hard",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Booker Prize is awarded for:",
      "options": [
        "Fiction literature",
        "Physics only",
        "Olympic sports",
        "Military gallantry"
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
      "question_text": "Oscar Awards are presented by:",
      "options": [
        "Academy of Motion Picture Arts and Sciences",
        "Nobel Foundation",
        "BCCI",
        "ICC"
      ],
      "correct_answer": 0,
      "explanation": "Oscars are the Academy Awards.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Jnanpith Award is for:",
      "options": [
        "Literature",
        "Sports coaching",
        "Science patents only",
        "Civil services"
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
      "question_text": "Padma Vibhushan is:",
      "options": [
        "The second-highest civilian award of India",
        "The highest gallantry award",
        "A sports-only award",
        "A state police medal only"
      ],
      "correct_answer": 0,
      "explanation": "Order is Bharat Ratna, then Padma Vibhushan, Padma Bhushan, Padma Shri.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Param Vir Chakra is awarded for:",
      "options": [
        "Highest military gallantry",
        "Literary excellence",
        "Olympic gold",
        "Cinema lifetime achievement"
      ],
      "correct_answer": 0,
      "explanation": "PVC is India's highest wartime gallantry award.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Ashoka Chakra is:",
      "options": [
        "Highest peacetime gallantry award",
        "A sports trophy",
        "A filmfare category",
        "A Nobel equivalent"
      ],
      "correct_answer": 0,
      "explanation": "Ashoka Chakra is the highest peacetime gallantry honour.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Ramon Magsaysay Award is often called:",
      "options": [
        "Asia's Nobel (popular description)",
        "India's Bharat Ratna duplicate",
        "Only a cricket award",
        "Only a Math Fields Medal"
      ],
      "correct_answer": 0,
      "explanation": "Magsaysay Awards honour outstanding service in Asia.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Fields Medal is awarded in:",
      "options": [
        "Mathematics",
        "Chemistry only",
        "Literature only",
        "Peace only"
      ],
      "correct_answer": 0,
      "explanation": "Fields Medal is a top honour in mathematics.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Grammy Awards recognise excellence in:",
      "options": [
        "Music",
        "Architecture only",
        "Diplomacy",
        "Athletics"
      ],
      "correct_answer": 0,
      "explanation": "Grammys are presented by the Recording Academy.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Pulitzer Prizes are associated mainly with:",
      "options": [
        "Journalism and letters (US)",
        "Only Olympic sports",
        "Only patents",
        "Only military medals"
      ],
      "correct_answer": 0,
      "explanation": "Pulitzers honour journalism, literature and music composition.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Sahitya Akademi Award is given for:",
      "options": [
        "Literary works in recognised Indian languages",
        "Only English novels abroad",
        "Only scientific papers",
        "Only sports biographies mandatory"
      ],
      "correct_answer": 0,
      "explanation": "Sahitya Akademi awards writers across Indian languages.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which award did Abhinav Bindra receive related to sports excellence at the highest civilian/sporting levels over his career?",
      "options": [
        "Olympic gold and national sporting honours",
        "Only Booker Prize",
        "Only Nobel Peace",
        "Only Grammy"
      ],
      "correct_answer": 0,
      "explanation": "Bindra's Olympic gold brought national sporting recognition.",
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
        "Padma Shri",
        "Arjuna Award",
        "Dronacharya Award"
      ],
      "correct_answer": 0,
      "explanation": "It is popularly dubbed an Alternative Nobel for social/environmental work.",
      "difficulty": "hard",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Bharat Ratna can be awarded to:",
      "options": [
        "Civilians for exceptional service (and has included sportspersons/artists)",
        "Only serving military below officer rank by rule exclusive",
        "Only foreign tourists",
        "Only corporate CEOs mandatory"
      ],
      "correct_answer": 0,
      "explanation": "Bharat Ratna is India's highest civilian award for exceptional service.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Who won the Nobel Peace Prize for Malala Fund activism (2014, shared)?",
      "options": [
        "Malala Yousafzai",
        "Only a sports coach",
        "Only an Oscar actor",
        "Only a chess champion"
      ],
      "correct_answer": 0,
      "explanation": "Malala Yousafzai shared the 2014 Nobel Peace Prize.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Abel Prize is for:",
      "options": [
        "Mathematics",
        "Chemistry industry only",
        "Olympic marathon",
        "Opera singing only"
      ],
      "correct_answer": 0,
      "explanation": "Abel Prize is a major mathematics award.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Dadasaheb Phalke Award recognises:",
      "options": [
        "Lifetime cinema lifetime achievement",
        "Sports coaching",
        "Gallantry",
        "Science patents"
      ],
      "correct_answer": 0,
      "explanation": "It is Indian cinema's highest honour.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Templeton Prize is associated with progress in:",
      "options": [
        "Spirituality / religion and science interface",
        "Only Formula One",
        "Only kabaddi",
        "Only GST compliance"
      ],
      "correct_answer": 0,
      "explanation": "Templeton Prize honours work on life's spiritual dimension.",
      "difficulty": "hard",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Which Indian composer duo has Grammy associations in popular memory of film music globalisation?",
      "options": [
        "A.R. Rahman (Oscar/Grammy-winning composer)",
        "Only a hockey coach",
        "Only a physicist at CERN",
        "Only a chess second"
      ],
      "correct_answer": 0,
      "explanation": "A.R. Rahman has won Oscars and Grammys for film music.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Pritzker Prize is for:",
      "options": [
        "Architecture",
        "Poetry only",
        "Boxing",
        "Cricket umpiring"
      ],
      "correct_answer": 0,
      "explanation": "Pritzker is often called architecture's highest honour.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Kalinga Prize (UNESCO) relates to:",
      "options": [
        "Popularisation of science",
        "Military strategy",
        "Fashion design",
        "Chess openings"
      ],
      "correct_answer": 0,
      "explanation": "UNESCO Kalinga Prize honours science communication.",
      "difficulty": "hard",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "The Stockholm Prize in Criminology is linked with:",
      "options": [
        "Sweden / criminology research recognition",
        "Only IPL fair play",
        "Only Padma system",
        "Only PVC"
      ],
      "correct_answer": 0,
      "explanation": "It is a major international prize in criminology.",
      "difficulty": "hard",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Shanti Swarup Bhatnagar Prize is awarded for:",
      "options": [
        "Science and technology research in India",
        "Only classical dance",
        "Only military gallantry",
        "Only journalism"
      ],
      "correct_answer": 0,
      "explanation": "Bhatnagar Prizes honour outstanding Indian scientists.",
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
      "question_text": "PM-KISAN provides income support to:",
      "options": [
        "Landholding farmer families (as per scheme rules)",
        "Only urban salaried employees",
        "Only NRIs",
        "Only defence PSUs"
      ],
      "correct_answer": 0,
      "explanation": "PM-KISAN transfers income support to eligible farmer families.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Ayushman Bharat PM-JAY health cover per family per year is up to:",
      "options": [
        "₹5 lakh",
        "₹50,000",
        "₹1 crore mandatory for all",
        "Unlimited global"
      ],
      "correct_answer": 0,
      "explanation": "PM-JAY covers up to ₹5 lakh per family per year.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Jal Jeevan Mission targets:",
      "options": [
        "Tap water to every rural household",
        "Only bottled water factories",
        "Only urban fountains",
        "Only industrial boilers"
      ],
      "correct_answer": 0,
      "explanation": "JJM aims for Functional Household Tap Connections in rural India.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "UDAN scheme improves:",
      "options": [
        "Regional air connectivity",
        "Only bullet train tracks",
        "Only rural broadband",
        "Only UPI cashback"
      ],
      "correct_answer": 0,
      "explanation": "UDAN makes flying affordable to underserved regional airports.",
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
        "Only foreign airlines",
        "Only IITs"
      ],
      "correct_answer": 0,
      "explanation": "PM SVANidhi provides microcredit to street vendors.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PM Vishwakarma scheme is for:",
      "options": [
        "Traditional artisans and craftspeople",
        "Only software exporters",
        "Only coal miners abroad",
        "Only film producers"
      ],
      "correct_answer": 0,
      "explanation": "It supports artisans with skills, tools and credit.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Ujjwala Yojana provides:",
      "options": [
        "LPG connections to eligible households",
        "Free smartphones to all adults",
        "Free cars",
        "Free international flights"
      ],
      "correct_answer": 0,
      "explanation": "PMUY focuses on clean cooking fuel access.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PMAY aims to provide:",
      "options": [
        "Housing for all (urban/rural verticals)",
        "Only office spaces for startups",
        "Only stadiums",
        "Only airports"
      ],
      "correct_answer": 0,
      "explanation": "Pradhan Mantri Awas Yojana addresses affordable housing.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "MUDRA loans target:",
      "options": [
        "Micro and small entrepreneurs",
        "Only billion-dollar unicorns",
        "Only state governments",
        "Only foreign portfolio investors"
      ],
      "correct_answer": 0,
      "explanation": "MUDRA refinances micro-enterprise lending.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Stand-Up India facilitates loans for:",
      "options": [
        "SC/ST and women entrepreneurs",
        "Only multinational banks' CEOs",
        "Only agricultural MSP",
        "Only defence imports"
      ],
      "correct_answer": 0,
      "explanation": "Stand-Up India promotes entrepreneurship among SC/ST and women.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Startup India is a flagship initiative for:",
      "options": [
        "Building a startup ecosystem",
        "Ending all private business",
        "Only traditional farming ban",
        "Only railway privatisation"
      ],
      "correct_answer": 0,
      "explanation": "Startup India eases compliance and funding pathways for startups.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Skill India mission focuses on:",
      "options": [
        "Vocational training and employability",
        "Only PhD fellowships abroad",
        "Only Olympic coaching",
        "Only space tourism"
      ],
      "correct_answer": 0,
      "explanation": "Skill India scales skill development programmes.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Digital India aims to:",
      "options": [
        "Transform India into a digitally empowered society",
        "Ban smartphones",
        "End Aadhaar",
        "Shut UPI"
      ],
      "correct_answer": 0,
      "explanation": "Digital India expands digital infrastructure and services.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Namami Gange is for:",
      "options": [
        "Cleaning and rejuvenating the Ganga",
        "Only Himalayan skiing",
        "Only desert afforestation in Thar alone",
        "Only coastal shipping"
      ],
      "correct_answer": 0,
      "explanation": "Namami Gange is the flagship Ganga rejuvenation mission.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Swachh Bharat Mission focuses on:",
      "options": [
        "Sanitation and cleanliness",
        "Only space debris",
        "Only Olympic medals",
        "Only GST rates"
      ],
      "correct_answer": 0,
      "explanation": "SBM drove toilet construction and behavioural change for sanitation.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PMFBY is related to:",
      "options": [
        "Crop insurance",
        "Health insurance only",
        "Motor insurance only",
        "Life insurance for NRIs only"
      ],
      "correct_answer": 0,
      "explanation": "Pradhan Mantri Fasal Bima Yojana is crop insurance.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "SVAMITVA scheme issues:",
      "options": [
        "Property cards in rural inhabited areas",
        "Only PAN cards",
        "Only passports",
        "Only driving licences"
      ],
      "correct_answer": 0,
      "explanation": "SVAMITVA uses drone survey for rural property rights.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Parvatmala relates to:",
      "options": [
        "National ropeways development",
        "Only coastal highways",
        "Only metro in plains",
        "Only inland waterways"
      ],
      "correct_answer": 0,
      "explanation": "Parvatmala develops ropeway connectivity in hilly regions.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "National Green Hydrogen Mission targets large-scale:",
      "options": [
        "Green hydrogen production",
        "Diesel locomotive revival only",
        "Coal import doubling",
        "Petrol price control only"
      ],
      "correct_answer": 0,
      "explanation": "It aims for ~5 MMT green hydrogen capacity by 2030.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PLI schemes incentivise:",
      "options": [
        "Domestic manufacturing scale-up",
        "Only imports without value addition",
        "Only cryptocurrency mining",
        "Only film dubbing"
      ],
      "correct_answer": 0,
      "explanation": "Production Linked Incentives reward incremental manufacturing.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "e-Shram portal is for:",
      "options": [
        "Unorganised workers' national database",
        "Only IAS cadre management",
        "Only Olympic athletes",
        "Only company directors"
      ],
      "correct_answer": 0,
      "explanation": "e-Shram registers unorganised workers for welfare reach.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Jan Dhan Yojana expanded:",
      "options": [
        "Financial inclusion via bank accounts",
        "Only stock trading for HNIs",
        "Only crypto exchanges",
        "Only NRI deposits"
      ],
      "correct_answer": 0,
      "explanation": "PMJDY brought basic bank accounts to the unbanked.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Beti Bachao Beti Padhao aims to:",
      "options": [
        "Improve child sex ratio and girls' education",
        "Only sports for boys",
        "Only IITs for men",
        "Only defence recruitment"
      ],
      "correct_answer": 0,
      "explanation": "BBBP addresses gender imbalance and girls' empowerment.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Poshan Abhiyaan focuses on:",
      "options": [
        "Nutrition outcomes",
        "Only highway construction",
        "Only 5G spectrum",
        "Only space launches"
      ],
      "correct_answer": 0,
      "explanation": "It is India's flagship nutrition mission.",
      "difficulty": "easy",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PM-eBus Sewa supports:",
      "options": [
        "Electric buses in cities",
        "Only diesel trucks nationwide mandate reverse",
        "Only private jets",
        "Only bullock carts"
      ],
      "correct_answer": 0,
      "explanation": "PM-eBus Sewa deploys e-buses in cities lacking organised bus services.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "One Nation One Ration Card enables:",
      "options": [
        "Portability of ration entitlements",
        "Only free air travel",
        "Only free laptops for all",
        "Only free cars"
      ],
      "correct_answer": 0,
      "explanation": "ONORC lets migrant beneficiaries access PDS across states.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "National Education Policy 2020 reforms are implemented via schemes under:",
      "options": [
        "Education ministry ecosystem (Samagra Shiksha etc.)",
        "Only RBI monetary policy",
        "Only ICC rules",
        "Only FIFA statutes"
      ],
      "correct_answer": 0,
      "explanation": "NEP implementation uses school/higher education schemes and frameworks.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "Day-NRLM / NRLM supports:",
      "options": [
        "Rural livelihoods and women's SHGs",
        "Only urban metro PPPs",
        "Only defence offsets",
        "Only film subsidies"
      ],
      "correct_answer": 0,
      "explanation": "National Rural Livelihoods Mission strengthens SHG-based livelihoods.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    },
    {
      "question_text": "PMAY-G refers to:",
      "options": [
        "Housing in rural areas under PMAY",
        "Only urban rental vouchers abroad",
        "Only commercial real estate REITs",
        "Only SEZ factories"
      ],
      "correct_answer": 0,
      "explanation": "PMAY-Gramin targets rural housing.",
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
        "Urban water supply and amenities",
        "Only village toilets",
        "Only interplanetary travel",
        "Only Olympic training"
      ],
      "correct_answer": 0,
      "explanation": "AMRUT improves urban infrastructure, especially water and sewerage.",
      "difficulty": "medium",
      "exam_types": [
        "upsc",
        "tnpsc",
        "ssc"
      ]
    }
  ]
};

function qtext(q) {
  return String(q.question_text || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

async function llen(key) {
  const r = await fetch(url + '/llen/' + encodeURIComponent(key), {
    headers: { Authorization: 'Bearer ' + token },
  });
  return (await r.json()).result ?? 0;
}

async function lrangeAll(key) {
  const r = await fetch(url + '/lrange/' + encodeURIComponent(key) + '/0/-1', {
    headers: { Authorization: 'Bearer ' + token },
  });
  return ((await r.json()).result || []).map((s) => {
    try { return JSON.parse(s); } catch { return { question_text: String(s) }; }
  });
}

async function rpush(key, items) {
  const BATCH = 25;
  let last = null;
  for (let i = 0; i < items.length; i += BATCH) {
    const slice = items.slice(i, i + BATCH).map((q) => JSON.stringify(q));
    const r = await fetch(url + '/pipeline', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify([['RPUSH', key, ...slice]]),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(JSON.stringify(j));
    last = j[0]?.result;
  }
  return last;
}

(async () => {
  const summary = { at: new Date().toISOString(), topics: {} };
  for (const [topic, items] of Object.entries(PACKS)) {
    const key = 'quiz:subject:current_affairs:tnpsc:' + topic;
    const before = await llen(key);
    const existing = await lrangeAll(key);
    const seen = new Set(existing.map(qtext).filter(Boolean));
    const fresh = items.filter((q) => {
      const t = qtext(q);
      if (!t || seen.has(t)) return false;
      seen.add(t);
      return true;
    });
    if (fresh.length) await rpush(key, fresh);
    const after = await llen(key);
    summary.topics[topic] = { key, before, pack: items.length, fresh: fresh.length, after, delta: after - before };
    console.log(topic, before, '->', after, '(+', after - before, 'fresh', fresh.length + ')');
  }
  fs.writeFileSync('C:/Users/ragul/agent-tools/mindwhite-audit/seed-ca-fill-result.json', JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
})().catch((e) => { console.error(e); process.exit(1); });
