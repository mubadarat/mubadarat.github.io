// قالب مبادرة تبيّنوا وأماكن العناصر عليه. العبارات والحالة في data.js. كل الأرقام ببكسل القالب (1254 × 1254).
window.INITIATIVE = {
  id: "tabayyanu", // كما في data.js
  fileName: "tabayyanu-card.jpg",
  size: 1254,
  template: "template.jpg",
  // يُرسم فوق الصورة الشخصية (أوراق الغصن)، ويمكن حذفه
  overlay: { src: "leaves.png", x: 56, y: 596 },
  ink: "#123a5a",
  accent: "#456340",

  // دائرة الصورة: bottom نصف القطر السفلي، و cut حدّ لا تتجاوزه الصورة نزولًا
  photo: { x: 230.5, y: 592, r: 171, bottom: 182, cut: 763, shift: 3 },
  name: { x: 219.5, y: 799, width: 296, size: 36 },
  role: { x: 219.5, top: 912, width: 336, height: 100, size: 24 },
  quote: {
    x: 824, y: 717, width: 660, top: 528, bottom: 982, size: 56,
    // علامتا الاقتباس تشغلان الزاويتين، فالأسطر المجاورة لهما أقصر
    markTop: 526, markBottom: 908, narrow: 490,
  },
};
