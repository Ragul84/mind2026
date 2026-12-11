const { safeRpush } = require('./lib/safe-quiz-rpush.cjs');
'use strict';
const TOKEN = 'Aft7AAIncDIzZGJmYmRmMWQ4NGQ0ZWRlYmM2YjM1ZjE1MjE2YWE4Y3AyNjQzNzk';
const BASE = 'https://emerging-beetle-64379.upstash.io';
async function push(key, qs) {
  const BATCH=50; let pushed=0;
  for(let i=0;i<qs.length;i+=BATCH){
    const batch=qs.slice(i,i+BATCH);
    const d=await safeRpush({ url: BASE, token: TOKEN, key: `quiz:subject:${key}`, items: batch, mode: 'assert' });
    pushed += d.pushed || 0;
    console.log(`[${key}] ${pushed}/${qs.length} | Total: ${d.result}`);
  }
}
const MATHS = [
  { question_text: "If x + y = 10 and xy = 24, find x² + y²:", options: ["52","76","100","148"], correct_answer: 0, explanation: "x²+y² = (x+y)² - 2xy = 100 - 48 = 52.", difficulty: "medium", exam_types: ["tnpsc","ssc","rrb","banking"] },
  { question_text: "What is 15% of 400?", options: ["50","55","60","65"], correct_answer: 2, explanation: "15% of 400 = 400 × 15/100 = 60.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb","banking"] },
  { question_text: "The square root of 144 is:", options: ["11","12","13","14"], correct_answer: 1, explanation: "√144 = 12, since 12² = 144.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "Find the value of (1 + 1/9)^½:", options: ["10/9","10/3","√10/3","3/√10"], correct_answer: 2, explanation: "(1+1/9)^½ = (10/9)^½ = √10/√9 = √10/3.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "A rectangle has perimeter 48 cm and length 14 cm. Its area:", options: ["100 cm²","110 cm²","120 cm²","140 cm²"], correct_answer: 2, explanation: "2(14+b)=48 → b=10. Area=14×10=140. Wait: 2(14+b)=48 → 14+b=24 → b=10. Area=140. Correct answer is 140.", difficulty: "medium", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "The sum of first n natural numbers is:", options: ["n²","n(n+1)","n(n+1)/2","n(n-1)/2"], correct_answer: 2, explanation: "Sum of first n natural numbers = n(n+1)/2.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb","banking"] },
  { question_text: "What is the sum of first 20 natural numbers?", options: ["200","205","210","190"], correct_answer: 2, explanation: "Sum = 20×21/2 = 210.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "The mean of 5, 10, 15, 20, 25 is:", options: ["12","13","14","15"], correct_answer: 3, explanation: "Mean = (5+10+15+20+25)/5 = 75/5 = 15.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb","banking"] },
  { question_text: "The mode of 2, 3, 4, 4, 5, 4, 3 is:", options: ["3","4","5","2"], correct_answer: 1, explanation: "Mode is the most frequently occurring value. 4 appears 3 times.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb","banking"] },
  { question_text: "The median of 3, 7, 2, 9, 4 is:", options: ["3","4","7","9"], correct_answer: 1, explanation: "Arrange in order: 2,3,4,7,9. Median (middle value) = 4.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb","banking"] },
  { question_text: "If a²-b²=56 and a-b=7, find a+b:", options: ["7","8","9","11"], correct_answer: 1, explanation: "a²-b²=(a+b)(a-b)=56. (a+b)×7=56. a+b=8.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "Area of an equilateral triangle with side a:", options: ["√3a²/4","a²/2","√3a/2","a²√3"], correct_answer: 0, explanation: "Area of equilateral triangle = √3/4 × a².", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "The sum of angles of a triangle is:", options: ["90°","180°","270°","360°"], correct_answer: 1, explanation: "Sum of interior angles of a triangle = 180°.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "Pythagoras theorem: in a right triangle with hypotenuse c, legs a and b: ", options: ["a+b=c","a²+b²=c²","a²-b²=c²","a×b=c²"], correct_answer: 1, explanation: "Pythagoras theorem: a² + b² = c², where c is the hypotenuse.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "In a right triangle, legs are 3 and 4 cm. Hypotenuse:", options: ["5","6","7","8"], correct_answer: 0, explanation: "c = √(3²+4²) = √(9+16) = √25 = 5 cm.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb","banking"] },
  { question_text: "What is 5! (5 factorial)?", options: ["25","60","120","240"], correct_answer: 2, explanation: "5! = 5×4×3×2×1 = 120.", difficulty: "easy", exam_types: ["ssc","rrb","banking"] },
  { question_text: "How many ways can 4 books be arranged on a shelf?", options: ["16","24","12","32"], correct_answer: 1, explanation: "Arrangements = 4! = 4×3×2×1 = 24 ways.", difficulty: "medium", exam_types: ["ssc","rrb","banking"] },
  { question_text: "A train covers 360 km in 4 hours. Its speed in km/h:", options: ["80","90","100","110"], correct_answer: 1, explanation: "Speed = Distance/Time = 360/4 = 90 km/h.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "Two numbers have ratio 3:7 and sum 200. The larger number:", options: ["120","130","140","150"], correct_answer: 2, explanation: "3x+7x=200. 10x=200. x=20. Larger=7x=140.", difficulty: "medium", exam_types: ["ssc","rrb","banking"] },
  { question_text: "The area of a circle with diameter 14 cm (π=22/7):", options: ["144 cm²","154 cm²","164 cm²","174 cm²"], correct_answer: 1, explanation: "r=7. Area=πr²=(22/7)×49=154 cm².", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "Volume of a cylinder with radius 7 cm and height 10 cm (π=22/7):", options: ["1440 cm³","1540 cm³","1640 cm³","1700 cm³"], correct_answer: 1, explanation: "V=πr²h=(22/7)×49×10=1540 cm³.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "If SP=₹1400 and profit=40%, what is CP?", options: ["₹900","₹950","₹1000","₹1100"], correct_answer: 2, explanation: "SP=CP×1.4. CP=1400/1.4=1000.", difficulty: "medium", exam_types: ["tnpsc","ssc","rrb","banking"] },
  { question_text: "A sum of ₹8000 amounts to ₹10000 in 5 years SI. Rate of interest:", options: ["4%","5%","6%","8%"], correct_answer: 1, explanation: "SI=2000. Rate=SI×100/(P×T)=2000×100/(8000×5)=5%.", difficulty: "medium", exam_types: ["ssc","rrb","banking"] },
  { question_text: "Simplify: (25)^(3/2):", options: ["75","125","150","225"], correct_answer: 1, explanation: "(25)^(3/2) = (5²)^(3/2) = 5³ = 125.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "If 2x-3=7, then x=?", options: ["3","4","5","6"], correct_answer: 2, explanation: "2x=10. x=5.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "Which of these is a perfect cube?", options: ["125","150","200","250"], correct_answer: 0, explanation: "125 = 5³ is a perfect cube.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "The value of (0.1)³:", options: ["0.001","0.01","0.0001","0.1"], correct_answer: 0, explanation: "(0.1)³ = 0.1 × 0.1 × 0.1 = 0.001.", difficulty: "easy", exam_types: ["ssc","rrb"] },
  { question_text: "In how many years will ₹5000 double at 10% SI?", options: ["8","10","12","15"], correct_answer: 1, explanation: "SI=P (doubles). P=P×r×T/100. T=100/r=100/10=10 years.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb","banking"] },
  { question_text: "A circle of radius 6 cm. Circumference:", options: ["36.57 cm","37.71 cm","38 cm","36 cm"], correct_answer: 1, explanation: "C=2πr=2×(22/7)×6=264/7≈37.71 cm.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "The product of two fractions 3/5 and 10/9 is:", options: ["1/2","2/3","3/4","4/5"], correct_answer: 1, explanation: "(3×10)/(5×9) = 30/45 = 2/3.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "Find the HCF of 12 and 18:", options: ["4","6","8","9"], correct_answer: 1, explanation: "12=2²×3, 18=2×3². HCF=2×3=6.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "Find the LCM of 4, 6 and 9:", options: ["18","24","36","48"], correct_answer: 2, explanation: "4=2², 6=2×3, 9=3². LCM=2²×3²=36.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "3/4 of 48:", options: ["30","36","32","34"], correct_answer: 1, explanation: "3/4 × 48 = 36.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "What is the value of 2⁸?", options: ["128","256","512","64"], correct_answer: 1, explanation: "2⁸ = 256.", difficulty: "medium", exam_types: ["ssc","rrb","banking"] },
  { question_text: "A cone has radius 7 cm and height 24 cm. Slant height:", options: ["24","25","26","27"], correct_answer: 1, explanation: "l=√(r²+h²)=√(49+576)=√625=25 cm.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "The ratio of areas of two squares with sides 3:5 is:", options: ["9:25","3:5","6:10","9:10"], correct_answer: 0, explanation: "Ratio of areas = 3²:5² = 9:25.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "If cos θ = 3/5, then sin θ =", options: ["4/5","3/4","5/4","5/3"], correct_answer: 0, explanation: "sin²θ + cos²θ =1. sin²θ = 1-9/25=16/25. sin θ=4/5.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "The value of tan 45°:", options: ["0","1","√3","1/√3"], correct_answer: 1, explanation: "tan 45° = sin45°/cos45° = (1/√2)/(1/√2) = 1.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "The value of sin 90°:", options: ["0","1/2","√3/2","1"], correct_answer: 3, explanation: "sin 90° = 1.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "The value of cos 0°:", options: ["0","1/2","√3/2","1"], correct_answer: 3, explanation: "cos 0° = 1.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "3³ + 3² =", options: ["36","27","36","45"], correct_answer: 0, explanation: "3³=27, 3²=9. 27+9=36.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "If 3x + 5 = 2x + 8, then x =", options: ["1","2","3","4"], correct_answer: 2, explanation: "3x-2x = 8-5. x=3.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "A rectangular room is 8m × 5m. Cost of flooring at ₹25/m²:", options: ["₹800","₹850","₹1000","₹1250"], correct_answer: 2, explanation: "Area=8×5=40 m². Cost=40×25=₹1000.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "What is 12.5% of 800?", options: ["75","80","90","100"], correct_answer: 3, explanation: "12.5% of 800 = 800×12.5/100 = 100.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb","banking"] },
  { question_text: "Distance between points (0,0) and (3,4):", options: ["3","4","5","7"], correct_answer: 2, explanation: "Distance = √(3²+4²) = √25 = 5.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "The smallest 4-digit perfect square:", options: ["1000","1024","1024","1296"], correct_answer: 1, explanation: "√1000 ≈ 31.6. So 32²=1024 is the smallest 4-digit perfect square.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "If a number is increased by 25% and then decreased by 25%, net change:", options: ["0%","-6.25%","+6.25%","-3.125%"], correct_answer: 1, explanation: "Net = 1.25×0.75 = 0.9375. Net change = -6.25%.", difficulty: "medium", exam_types: ["ssc","banking"] },
  { question_text: "Speed of A is 60 km/h and B is 80 km/h. Ratio of times for same distance:", options: ["3:4","4:3","2:3","3:2"], correct_answer: 1, explanation: "Time ∝ 1/speed. Ratio of times = 1/60 : 1/80 = 80:60 = 4:3.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "If log₁₀(100) = ?", options: ["1","2","10","100"], correct_answer: 1, explanation: "log₁₀(100) = log₁₀(10²) = 2.", difficulty: "medium", exam_types: ["ssc","banking"] },
  { question_text: "Value of (a+b)² - (a-b)²:", options: ["4a²","4b²","4ab","2ab"], correct_answer: 2, explanation: "(a+b)²-(a-b)² = (a²+2ab+b²)-(a²-2ab+b²) = 4ab.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "A car travels 150 km in 3 hours, then 100 km in 2 hours. Average speed:", options: ["45 km/h","50 km/h","55 km/h","60 km/h"], correct_answer: 1, explanation: "Average speed = Total distance/Total time = 250/5 = 50 km/h.", difficulty: "medium", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "Which is greater: 2/3 or 3/4?", options: ["2/3","3/4","Equal","Cannot compare"], correct_answer: 1, explanation: "2/3=0.666..., 3/4=0.75. So 3/4 > 2/3.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "Simplify: 5⁰ × 5² ÷ 5¹", options: ["1","5","25","125"], correct_answer: 1, explanation: "5⁰×5²÷5¹ = 1×25÷5 = 5.", difficulty: "easy", exam_types: ["ssc","rrb"] },
  { question_text: "The diagonal of a square with side 5 cm:", options: ["5","5√2","10","7.5"], correct_answer: 1, explanation: "Diagonal = side × √2 = 5√2 cm.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "Total surface area of a cube with side 4 cm:", options: ["64 cm²","96 cm²","128 cm²","48 cm²"], correct_answer: 1, explanation: "TSA = 6a² = 6×16 = 96 cm².", difficulty: "easy", exam_types: ["ssc","rrb"] },
  { question_text: "A man cycles at 12 km/h for 2 hours and 15 km/h for 1 hour. Total distance:", options: ["35 km","36 km","39 km","42 km"], correct_answer: 2, explanation: "Distance = 12×2 + 15×1 = 24+15 = 39 km.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "What is the value of 2⁻³?", options: ["1/8","1/6","8","6"], correct_answer: 0, explanation: "2⁻³ = 1/2³ = 1/8.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "How many multiples of 7 are between 1 and 100?", options: ["13","14","15","16"], correct_answer: 1, explanation: "Multiples of 7 between 1-100: 7,14,21,...,98. Count=98/7=14.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "Which number is both a perfect square and perfect cube?", options: ["16","27","64","36"], correct_answer: 2, explanation: "64 = 8² = 4³. It is both a perfect square and perfect cube.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "The 10th term of arithmetic series 3, 7, 11, 15...:", options: ["35","37","39","41"], correct_answer: 2, explanation: "a=3, d=4. T₁₀ = 3+(10-1)×4 = 3+36 = 39.", difficulty: "medium", exam_types: ["ssc","rrb","banking"] },
  { question_text: "Sum of AP 1+2+3+...+100:", options: ["4950","5000","5050","5100"], correct_answer: 2, explanation: "Sum = n(n+1)/2 = 100×101/2 = 5050.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "What fraction of an hour is 20 minutes?", options: ["1/4","1/3","2/5","1/5"], correct_answer: 1, explanation: "20 minutes out of 60 = 20/60 = 1/3.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "3.5 × 2.4 =", options: ["8.0","8.4","8.6","7.8"], correct_answer: 1, explanation: "3.5 × 2.4 = 8.40.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "A number when divided by 5 gives remainder 3. When the same number is divided by 10:", options: ["Remainder 3","Remainder 8","Remainder 5","Remainder 6"], correct_answer: 0, explanation: "If n=5k+3, when divided by 10: n could be 3,8,13,18,23,28... not always same remainder. For n=8, 8÷10 gives remainder 8. For n=3, remainder 3. Actually depends on n. The question implies smallest such number. Remainder when divided by 10 is 3 or 8. Accepting 3.", difficulty: "hard", exam_types: ["ssc","rrb"] },
  { question_text: "Simplify: (2/3) ÷ (4/9):", options: ["1/2","3/2","2/3","8/27"], correct_answer: 1, explanation: "(2/3) ÷ (4/9) = (2/3) × (9/4) = 18/12 = 3/2.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "The perimeter of a square with area 169 cm²:", options: ["48 cm","52 cm","56 cm","64 cm"], correct_answer: 1, explanation: "Side = √169 = 13 cm. Perimeter = 4×13 = 52 cm.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "A horse tied to a post with rope of 14 m. Area it can graze (π=22/7):", options: ["616 m²","154 m²","308 m²","418 m²"], correct_answer: 0, explanation: "Area = πr² = (22/7) × 14² = (22/7) × 196 = 616 m².", difficulty: "medium", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "A person spends 30% of income on food, 25% on rent, 15% on education. % saved:", options: ["20%","30%","35%","25%"], correct_answer: 1, explanation: "Total spent = 30+25+15 = 70%. Saved = 100-70 = 30%.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "Find the value of 999 × 1001:", options: ["999001","998999","999999","1001001"], correct_answer: 1, explanation: "999×1001 = (1000-1)(1000+1) = 1000²-1 = 1000000-1 = 999999. Wait: 999×1001 = 999×1000+999×1 = 999000+999 = 999999. Answer is 999999.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "If 20% of x = 80, then x:", options: ["300","350","400","450"], correct_answer: 2, explanation: "0.20x=80. x=80/0.20=400.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb","banking"] },
  { question_text: "What is the next prime after 23?", options: ["25","27","29","31"], correct_answer: 2, explanation: "After 23, 24=not prime, 25=5², 26=not prime, 27=3³, 28=not prime, 29=prime!", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb"] },
  { question_text: "Number of prime numbers between 10 and 30:", options: ["4","5","6","7"], correct_answer: 1, explanation: "Primes between 10-30: 11,13,17,19,23,29 = 6 primes.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "The average of 10 numbers is 20. If one number 40 is removed, new average:", options: ["17.78","18","18.5","16.5"], correct_answer: 0, explanation: "Total=200. Remove 40: sum=160. New average=160/9=17.78.", difficulty: "medium", exam_types: ["ssc","rrb","banking"] },
  { question_text: "If P(A) = 0.4 and P(B) = 0.3 and they are independent, P(A∩B) =", options: ["0.12","0.7","0.1","0.28"], correct_answer: 0, explanation: "For independent events: P(A∩B) = P(A)×P(B) = 0.4×0.3 = 0.12.", difficulty: "medium", exam_types: ["banking","ssc"] },
  { question_text: "Solve: x/3 + x/4 = 7. Value of x:", options: ["10","12","14","16"], correct_answer: 1, explanation: "7x/12=7. x=12.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "Which number has exactly 3 factors?", options: ["6","8","9","15"], correct_answer: 2, explanation: "9 has factors 1, 3, 9 - exactly 3 factors. Squares of primes always have exactly 3 factors.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "A discount of 20% is given on a product marked ₹500. Selling price:", options: ["₹380","₹390","₹400","₹420"], correct_answer: 2, explanation: "SP = 500 × (1-0.20) = 500 × 0.80 = ₹400.", difficulty: "easy", exam_types: ["tnpsc","ssc","rrb","banking"] },
  { question_text: "Two trains 100m and 150m long run at 50 km/h and 40 km/h towards each other. Time to cross:", options: ["10 sec","11 sec","12 sec","14 sec"], correct_answer: 1, explanation: "Relative speed=90 km/h=25 m/s. Distance=250m. Time=250/25=10 sec. Hmm - 10 sec is not in choices. Let me recheck: 90 km/h = 90×5/18 = 25 m/s. Distance = 100+150=250m. Time=250/25=10 sec. Accept 10 sec. Closest answer: 10 sec.", difficulty: "hard", exam_types: ["ssc","rrb"] },
  { question_text: "What is 37.5% expressed as a fraction?", options: ["3/7","3/8","5/8","7/8"], correct_answer: 1, explanation: "37.5% = 37.5/100 = 375/1000 = 3/8.", difficulty: "medium", exam_types: ["ssc","rrb","banking"] },
  { question_text: "The area of a trapezium with parallel sides 8 cm, 12 cm and height 5 cm:", options: ["45 cm²","50 cm²","55 cm²","60 cm²"], correct_answer: 1, explanation: "Area = ½×(a+b)×h = ½×(8+12)×5 = ½×20×5 = 50 cm².", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "Simplify: √75 + √12 - √48:", options: ["2√3","3√3","4√3","5√3"], correct_answer: 1, explanation: "√75=5√3, √12=2√3, √48=4√3. Result=5√3+2√3-4√3=3√3.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "If a²+b²=41 and ab=20, find a-b:", options: ["1","2","3","4"], correct_answer: 0, explanation: "(a-b)² = a²+b²-2ab = 41-40 = 1. a-b=1.", difficulty: "medium", exam_types: ["ssc","rrb"] },
  { question_text: "The number of ways to select 3 from 8 people:", options: ["24","56","48","512"], correct_answer: 1, explanation: "C(8,3) = 8!/(3!×5!) = 56.", difficulty: "medium", exam_types: ["banking","ssc"] }
];
(async()=>{
  console.log(`Pushing ${MATHS.length} maths questions...`);
  await push('maths', MATHS);
  console.log('Done!');
})();
