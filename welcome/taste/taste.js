import { autoBoards } from '../lib/board.js';
autoBoards(() => {}, { fill: 0.8 });
// the dealt moment: one pulse runs down the steps when the section arrives
const lesson = document.querySelector('.lesson');
new IntersectionObserver((es, io) => { if (es[0].isIntersecting) { lesson.classList.add('in'); io.disconnect(); } }, { threshold: 0.5 }).observe(lesson);
