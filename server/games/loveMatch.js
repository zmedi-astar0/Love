import { createQuestionGame } from './questionGame.js';

const BANK = ['بحر|جبل', 'خروجة برّه|سهرة في البيت', 'ورد|شوكولاتة', 'الصبح بدري|السهر بالليل', 'مكالمة طويلة|رسايل كتير', 'حلو|حادق', 'سفر|هدية غالية', 'فيلم رومانسي|فيلم كوميدي']
  .map((x) => ({ q: 'تختاروا إيه؟', c: x.split('|') }));

export default createQuestionGame({
  key: 'loveMatch', name: 'توافق القلوب', icon: 'heart',
  description: 'اختاروا في السر، ولو اختياركم واحد تاخدوا نقط',
  rounds: 8, timeSec: 15, bank: BANK, match: true,
  build: (i) => ({ text: i.q, choices: i.c, correct: -1 }),
  custom: (q) => ({ q, c: ['أيوه', 'لأ'] }),
});
