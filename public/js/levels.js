'use strict';
/* 每个技能分类的 L1–L5 描述（中英双语） */

export const LEVELS = {
  music: {
    zh: [
      '会调音、按 3 个基础和弦，能弹唱一首极简的歌',
      '和弦转换不卡顿，能完整弹一首流行歌，会基础节奏型',
      '讲得清和声与节奏原理，能带学生完成一首完整曲目并纠错',
      '能处理转调、即兴伴奏与不同风格，会制定系统练习计划',
      '舞台/竞赛级：编配、录音与演出指导都能给',
    ],
    en: [
      'Tune up, hold three chords, play through one very simple song',
      'Change chords smoothly and play a full pop song with a basic groove',
      'Explain harmony and rhythm, guide a student through a complete piece and fix mistakes',
      'Handle key changes, comping and different styles, and build a real practice plan',
      'Stage or competition level: arrangement, recording and performance coaching',
    ],
  },
  language: {
    zh: [
      '发音与音标入门，能自我介绍，掌握 50 个高频词',
      '能应付点餐、问路这类日常对话，听懂慢速材料',
      '讲得清语法结构，能纠发音和写作，带主题讨论',
      '学术与专业表达：报告、辩论、改稿都能带',
      '口译、演讲或考试高分的策略级指导',
    ],
    en: [
      'Sounds and phonetics from zero: introduce yourself with 50 high-frequency words',
      'Handle daily conversations (ordering, directions) and understand slow audio',
      'Explain grammar clearly, correct pronunciation and writing, lead topic discussions',
      'Academic and professional speaking: presentations, debate, and editing',
      'Interpreting, public speaking or top-score exam strategy',
    ],
  },
  code: {
    zh: [
      '环境安装与语法入门，能写出 30 行的小脚本',
      '会用列表、字典、函数，能自己看懂并修掉报错',
      '讲得清抽象（类、递归、复杂度），带一个小项目',
      '工程化：测试、Git、性能剖析与代码评审',
      '系统设计、竞赛或生产级项目指导',
    ],
    en: [
      'Set up the environment and write a 30-line script',
      'Use lists, dicts and functions; read and fix your own errors',
      'Explain abstraction (classes, recursion, complexity) and guide a small project',
      'Engineering habits: tests, Git, profiling and code review',
      'System design, contests or production-grade project coaching',
    ],
  },
  design: {
    zh: [
      '认识软件界面与基础排版，能临摹一张海报',
      '掌握配色、字体与网格，能独立做完整一页',
      '讲得清信息层级与品牌逻辑，带出一个作品集页面',
      '完整视觉系统与动效，能评审并打磨作品',
      '商业级品牌方案与大赛作品指导',
    ],
    en: [
      'Learn the tools and basic layout by recreating a poster',
      'Colour, type and grids: design a complete page on your own',
      'Explain hierarchy and brand logic, and produce a portfolio page',
      'Full visual systems and motion; critique and polish work',
      'Commercial brand work and competition-level portfolio coaching',
    ],
  },
  sport: {
    zh: [
      '基础动作与热身，知道怎么避免受伤',
      '动作标准、体能达标，能完成一次完整训练',
      '讲得清发力与训练原理，带计划并纠正动作',
      '专项技术与周期化训练安排',
      '竞赛或教练级：比赛策略与长期体能规划',
    ],
    en: [
      'Basic movement and warm-ups, with injury prevention',
      'Clean form and baseline fitness; complete a full session',
      'Explain mechanics and training principles, write plans and correct form',
      'Sport-specific technique and periodised training',
      'Competition or coaching level: tactics and long-term conditioning',
    ],
  },
  dance: {
    zh: [
      '基础律动与 8 拍组合，能跟上音乐',
      '完整跳下一支入门舞，动作不漏拍',
      '讲得清风格与表现力，能拆解动作教人',
      '编舞与舞台调度，能带小群舞',
      '比赛或演出级：作品编排与舞台呈现',
    ],
    en: [
      'Basic groove and 8-count combinations, staying with the music',
      'Perform one beginner routine cleanly, on beat',
      'Explain style and expression, break moves down for a learner',
      'Choreography and staging, including small group pieces',
      'Competition or stage level: original work and performance direction',
    ],
  },
  cooking: {
    zh: [
      '刀工、火候基础，能做出三道家常菜',
      '能安排一桌菜的时间线，不手忙脚乱',
      '讲得清调味、油温与发酵原理，能改配方',
      '宴客菜单设计与成本控制',
      '专业厨房或开店级的流程与出品',
    ],
    en: [
      'Knife skills and heat control: cook three home dishes',
      'Run the timeline for a whole meal without panic',
      'Explain seasoning, oil temperature and fermentation, and adapt recipes',
      'Dinner-party menus with cost control',
      'Professional kitchen or opening-a-place level workflow',
    ],
  },
  career: {
    zh: [
      '简历结构与自我盘点，知道自己有什么',
      '拆解目标岗位，写出一页能投的简历',
      '面试问答与项目讲述，能把经历讲成故事',
      '模拟面试、谈薪与多 offer 选择',
      '求职策略、转行路径与长期职业规划',
    ],
    en: [
      'CV structure and a self-inventory of what you actually have',
      'Break down a target role and write a one-page CV worth sending',
      'Interview answers and project stories that land',
      'Mock interviews, salary negotiation and comparing offers',
      'Job-search strategy, career switching and long-term planning',
    ],
  },
  crafts: {
    zh: [
      '认识工具与安全，完成一个小物件',
      '掌握一种基础工艺（缝/木/陶），做出成品',
      '讲得清结构与精度，能教人复刻',
      '复杂作品与材料选择，能解决工艺难点',
      '工作室级：批量制作、展售与定制',
    ],
    en: [
      'Tools and safety, then finish one small object',
      'One core craft (sewing, wood, clay) taken to a finished piece',
      'Explain structure and precision, and teach someone to replicate it',
      'Complex pieces and material choice; solve tricky craft problems',
      'Studio level: batch production, selling and commissions',
    ],
  },
  business: {
    zh: [
      '商业画布与成本意识，能说清一个点子',
      '会定价、算简单财务表，知道钱从哪来往哪去',
      '用户验证与渠道选择，能跑一次小规模测试',
      '增长与现金流管理，能带一个小团队',
      '融资、规模化与长期经营',
    ],
    en: [
      'Business model canvas and cost awareness: explain an idea clearly',
      'Price it and build a simple financial sheet; know where money moves',
      'Customer validation and channel choice; run a small test',
      'Growth and cash-flow management; lead a small team',
      'Fundraising, scaling and long-term operations',
    ],
  },
  games: {
    zh: [
      '规则与基本战术，能完整下完一局',
      '开局与残局基础，能复盘自己的一盘',
      '讲得清战术组合，能带针对性练习',
      '比赛策略与心理调节',
      '竞赛级：开局库、针对性训练与临场指导',
    ],
    en: [
      'Rules and basic tactics; finish a full game',
      'Openings and endgames; review your own game',
      'Explain tactical combinations and run focused drills',
      'Match strategy and the mental side',
      'Competition level: opening prep, targeted training and coaching',
    ],
  },
};

export function levelText(cat, level) {
  const entry = LEVELS[cat];
  if (!entry) return '';
  const list = entry.zh && entry.en ? entry : null;
  if (!list) return '';
  return list[level - 1] || '';
}
