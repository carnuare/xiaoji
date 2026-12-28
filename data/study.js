// ============================================================
// Study Resources: Grammar, Composer Chips, Bot Replies, Quizzes
// ============================================================
const GRAMMAR_CARDS = [
  {
    "level": "HSK 1",
    "pattern": "在 + Place + Verb",
    "meaning": "Doing something at a place",
    "example": "我在家喝茶。",
    "pinyin": "Wǒ zài jiā hē chá.",
    "en": "I drink tea at home.",
    "meaningEs": "Hacer algo en un lugar",
    "es": "Bebo té en casa."
  },
  {
    "level": "HSK 1",
    "pattern": "太 + Adj + 了！",
    "meaning": "So / Too [adjective]!",
    "example": "今天天气太好了！",
    "pinyin": "Jīntiān tiānqì tài hǎo le!",
    "en": "Today's weather is so great!",
    "meaningEs": "¡Demasiado / Tan [adjetivo]!",
    "es": "¡Hoy hace un tiempo genial!"
  },
  {
    "level": "HSK 1",
    "pattern": "Verb + 了",
    "meaning": "Completed action",
    "example": "我买了一个杯子。",
    "pinyin": "Wǒ mǎi le yígè bēizi.",
    "en": "I bought a cup.",
    "meaningEs": "Acción completada",
    "es": "Compré una taza."
  },
  {
    "level": "HSK 1",
    "pattern": "在 + Verb (ongoing)",
    "meaning": "Currently doing (-ing)",
    "example": "你在看什么书？",
    "pinyin": "Nǐ zài kàn shénme shū?",
    "en": "What book are you reading?",
    "meaningEs": "Estar haciendo algo (gerundio)",
    "es": "¿Qué libro estás leyendo?"
  },
  {
    "level": "HSK 2",
    "pattern": "A 比 B + Adj (+ 多了)",
    "meaning": "A is (much) more [adj] than B",
    "example": "那儿比北京暖和多了。",
    "pinyin": "Nàr bǐ Běijīng nuǎnhuo duō le.",
    "en": "There is much warmer than Beijing.",
    "meaningEs": "A es (mucho) más [adj] que B",
    "es": "Allí hace mucho más calor que en Pekín."
  },
  {
    "level": "HSK 2",
    "pattern": "虽然……，但是……",
    "meaning": "Although..., (but)...",
    "example": "虽然喝了咖啡，但是还是很困。",
    "pinyin": "Suīrán hē le kāfēi, dànshì háishi hěn kùn.",
    "en": "Even though I drank coffee, I'm still sleepy.",
    "meaningEs": "Aunque..., (pero)...",
    "es": "Aunque bebí café, todavía tengo sueño."
  },
  {
    "level": "HSK 2",
    "pattern": "因为……，所以……",
    "meaning": "Because..., therefore...",
    "example": "因为下雨了，所以我在家睡觉。",
    "pinyin": "Yīnwèi xiàyǔ le, suǒyǐ wǒ zài jiā shuìjiào.",
    "en": "Because it rained, I'm sleeping at home.",
    "meaningEs": "Porque..., por eso...",
    "es": "Como llovió, estoy durmiendo en casa."
  },
  {
    "level": "HSK 2",
    "pattern": "Verb + 过",
    "meaning": "Have experienced doing X",
    "example": "你看过这个电影吗？",
    "pinyin": "Nǐ kàn guo zhège diànyǐng ma?",
    "en": "Have you ever seen this movie?",
    "meaningEs": "Haber experimentado hacer X",
    "es": "¿Alguna vez has visto esta película?"
  },
  {
    "level": "HSK 2",
    "pattern": "Verb + 得 + Adj",
    "meaning": "Doing something [well/fast/etc.]",
    "example": "周末过得太快了！",
    "pinyin": "Zhōumò guò de tài kuài le!",
    "en": "The weekend goes by too fast!",
    "meaningEs": "Hacer algo [bien/rápido/etc.]",
    "es": "¡El fin de semana pasa demasiado rápido!"
  },
  {
    "level": "HSK 2",
    "pattern": "A 离 B 很近 / 很远",
    "meaning": "A is close to / far from B",
    "example": "面馆离公司很近。",
    "pinyin": "Miànguǎn lí gōngsī hěn jìn.",
    "en": "The noodle shop is very close to the office.",
    "meaningEs": "A está cerca / lejos de B",
    "es": "La tienda de fideos está muy cerca de la oficina."
  }
];

const COMPOSER_CHIPS = [
  {
    "text": "大家好！",
    "en": "Hi everyone!",
    "level": "HSK 1",
    "es": "¡Hola a todos!"
  },
  {
    "text": "今天天气很好！",
    "en": "Nice weather today!",
    "level": "HSK 1",
    "es": "¡Hoy hace buen tiempo!"
  },
  {
    "text": "我在学习汉语。",
    "en": "I'm studying Chinese.",
    "level": "HSK 1",
    "es": "Estoy estudiando chino."
  },
  {
    "text": "今天很累，想喝咖啡。",
    "en": "Tired today, want coffee.",
    "level": "HSK 2",
    "es": "Cansado hoy, quiero café."
  },
  {
    "text": "中午吃了很好吃的中国菜！",
    "en": "Ate delicious Chinese food!",
    "level": "HSK 2",
    "es": "¡Comí comida china riquísima!"
  },
  {
    "text": "哈哈哈，太可爱了！",
    "en": "Hahaha, so cute!",
    "level": "Mixed",
    "es": "¡Jajaja, qué adorable!"
  },
  {
    "text": "每天学习中文打卡！",
    "en": "Daily Chinese check-in!",
    "level": "Mixed",
    "es": "¡Check-in diario de chino!"
  }
];

const AUTO_REPLIES = [
  {
    "keywords": [
      "吃",
      "饭",
      "菜",
      "面",
      "饺子",
      "饿",
      "火锅",
      "苹果",
      "西瓜",
      "好吃"
    ],
    "author": "ahua",
    "level": "mixed",
    "text": "听起来太好吃了！我也饿了，明天一起去吃吧！😋",
    "pinyin": "Tīngqǐlái tài hǎochī le! Wǒ yě è le, míngtiān yìqǐ qù chī ba!",
    "english": "That sounds so delicious! I'm hungry too — let's go eat together tomorrow!",
    "es": "¡Eso suena riquísimo! Yo también tengo hambre, ¡vamos juntos a comer mañana!",
    "note": "「听起来 + adj」 = 'sounds [delicious/good]'.",
    "noteEs": "「听起来 + adj」 = 'suena [delicioso/bien]'."
  },
  {
    "keywords": [
      "茶",
      "咖啡",
      "奶茶",
      "喝",
      "水",
      "渴"
    ],
    "author": "aqiang",
    "level": "hsk2",
    "text": "我也想喝一杯！没有咖啡和茶我不能工作！☕",
    "pinyin": "Wǒ yě xiǎng hē yì bēi! Méiyǒu kāfēi hé chá wǒ bùnéng gōngzuò!",
    "english": "I want a cup too! Without coffee and tea I can't work!",
    "es": "¡Yo también quiero una taza! ¡Sin café ni té no puedo trabajar!",
    "note": "「一杯」 = 'one cup'. Using 「没有...不能...」 means 'without X, cannot Y'.",
    "noteEs": "「一杯」 = 'una taza'. 「没有...不能...」 significa 'sin X, no puedo Y'."
  },
  {
    "keywords": [
      "猫",
      "狗",
      "可爱",
      "喵"
    ],
    "author": "xiaoju",
    "level": "mixed",
    "text": "喵！我也喜欢小猫和小狗，都太可爱了！🐱🐶",
    "pinyin": "Miāo! Wǒ yě xǐhuan xiǎomāo hé xiǎogǒu, dōu tài kě'ài le!",
    "english": "Meow! I like kittens and puppies too, they're all so cute!",
    "es": "¡Miau! A mí también me gustan los gatitos y perritos, ¡todos son tan adorables!",
    "note": "「都」(dōu) refers back to both kittens and puppies!",
    "noteEs": "「都」(dōu) se refiere tanto a los gatitos como a los perritos."
  },
  {
    "keywords": [
      "学",
      "汉语",
      "中文",
      "字",
      "书",
      "打卡",
      "考试",
      "老师"
    ],
    "author": "wanglaoshi",
    "level": "mixed",
    "text": "写得太好了！每天练习中文，你一定会越来越好！666！👏",
    "pinyin": "Xiě de tài hǎo le! Měitiān liànxí Zhōngwén, nǐ yídìng huì yuè lái yuè hǎo! 666!",
    "english": "Written so well! Practicing Chinese every day, you'll definitely get better and better! 666!",
    "es": "¡Muy bien escrito! Practicando chino cada día seguro mejorarás cada vez más. ¡666!",
    "note": "「写得太好了」 uses 「Verb + 得 + adj」 to praise how well you did something!",
    "noteEs": "「写得太好了」 usa 「Verbo + 得 + adj」 para elogiar lo bien que lo hiciste."
  },
  {
    "keywords": [
      "累",
      "上班",
      "工作",
      "忙",
      "困",
      "摸鱼",
      "生病"
    ],
    "author": "xiaomei",
    "level": "mixed",
    "text": "辛苦了！多喝热水，晚上早一点儿休息吧！💪",
    "pinyin": "Xīnkǔ le! Duō hē rèshuǐ, wǎnshang zǎo yìdiǎnr xiūxi ba!",
    "english": "You've worked hard! Drink more hot water and rest a bit earlier tonight!",
    "es": "¡Has trabajado duro! Bebe más agua caliente y descansa un poco antes esta noche.",
    "note": "「辛苦了」(xīnkǔ le) is one of the warmest everyday Chinese phrases to comfort someone who's tired/working hard.",
    "noteEs": "「辛苦了」(xīnkǔ le) es una de las frases más cálidas para consolar o agradecer a quien trabaja duro."
  },
  {
    "keywords": [
      "天气",
      "下雨",
      "下雪",
      "冷",
      "热",
      "晴",
      "旅游",
      "出去"
    ],
    "author": "linlin",
    "level": "hsk2",
    "text": "今天天气真的不错！希望周末也是晴天！☀️",
    "pinyin": "Jīntiān tiānqì zhēnde búcuò! Xīwàng zhōumò yě shì qíngtiān!",
    "english": "Today's weather really is nice! Hope the weekend is sunny too!",
    "es": "¡Hoy de verdad hace buen tiempo! ¡Espero que el fin de semana también haga sol!",
    "note": "「不错」(búcuò) literally means 'not wrong' → 'pretty good / nice!'",
    "noteEs": "「不错」(búcuò) significa literalmente 'no está mal' → '¡bastante bien!'."
  },
  {
    "keywords": [
      "你好",
      "大家好",
      "早安",
      "晚安",
      "哈哈"
    ],
    "author": "anna",
    "level": "mixed",
    "text": "你好！很高兴认识你！我们一起学习汉语吧！😊",
    "pinyin": "Nǐhǎo! Hěn gāoxìng rènshi nǐ! Wǒmen yìqǐ xuéxí Hànyǔ ba!",
    "english": "Hello! So happy to meet you! Let's study Chinese together!",
    "es": "¡Hola! ¡Encantada de conocerte! ¡Estudiemos chino juntos!",
    "note": "「很高兴认识你」(Nice to meet you!) is an essential HSK 1 social greeting.",
    "noteEs": "「很高兴认识你」(¡Encantado de conocerte!) es un saludo esencial de HSK 1."
  }
];

const FALLBACK_REPLIES = [
  {
    "author": "xiaomei",
    "level": "mixed",
    "text": "哈哈哈，太好了！点赞！👍",
    "pinyin": "Hāhāhā, tài hǎo le! Diǎnzàn!",
    "english": "Hahaha, awesome! Hit like!",
    "es": "¡Jajaja, genial! ¡Like!",
    "note": "Short and sweet Chinese social media support!",
    "noteEs": "¡Apoyo corto y simpático de redes sociales chinas!"
  },
  {
    "author": "daming",
    "level": "hsk2",
    "text": "说得很好！你今天高兴吗？😊",
    "pinyin": "Shuō de hěn hǎo! Nǐ jīntiān gāoxìng ma?",
    "english": "Well said! Are you happy today?",
    "es": "¡Muy bien dicho! ¿Estás contento hoy?",
    "note": "「说得很好」 = 'well said / spoken very well'.",
    "noteEs": "「说得很好」 = 'muy bien dicho / hablado'."
  },
  {
    "author": "wanglaoshi",
    "level": "mixed",
    "text": "不错！继续用中文发动态，加油！",
    "pinyin": "Búcuò! Jìxù yòng Zhōngwén fā dòngtài, jiāyóu!",
    "english": "Pretty good! Keep posting updates in Chinese, you got this!",
    "es": "¡Nada mal! Sigue publicando en chino, ¡ánimo!",
    "note": "「发动态」 means 'post a status update' on Chinese social platforms.",
    "noteEs": "「发动态」 significa 'publicar una actualización/estado' en redes chinas."
  }
];

const FILL_QUIZ = [
  {
    "level": "HSK 1",
    "before": "今天天气",
    "after": "好了！",
    "answer": "太",
    "options": [
      "太",
      "谁",
      "几",
      "去"
    ],
    "pinyin": "Jīntiān tiānqì tài hǎo le!",
    "en": "Today's weather is SO great!",
    "hint": "Pattern: ___ + adj + 了!",
    "es": "¡Hoy hace un tiempo GENIAL!",
    "hintEs": "Patrón: ___ + adjetivo + 了!"
  },
  {
    "level": "HSK 1",
    "before": "我",
    "after": "家喝茶、看书。",
    "answer": "在",
    "options": [
      "在",
      "和",
      "是",
      "叫"
    ],
    "pinyin": "Wǒ zài jiā hē chá, kàn shū.",
    "en": "I drink tea and read at home.",
    "hint": "Preposition for location ('at home').",
    "es": "Bebo té y leo en casa.",
    "hintEs": "Preposición de lugar ('en casa')."
  },
  {
    "level": "HSK 1",
    "before": "你喜欢吃中国菜",
    "after": "？",
    "answer": "吗",
    "options": [
      "吗",
      "的",
      "了",
      "很"
    ],
    "pinyin": "Nǐ xǐhuan chī Zhōngguócài ma?",
    "en": "Do you like eating Chinese food?",
    "hint": "Yes/no question particle at the end.",
    "es": "¿Te gusta comer comida china?",
    "hintEs": "Partícula al final para preguntas de sí/no."
  },
  {
    "level": "HSK 1",
    "before": "我买了一",
    "after": "汉语书。",
    "answer": "本",
    "options": [
      "本",
      "岁",
      "块",
      "点"
    ],
    "pinyin": "Wǒ mǎi le yì běn Hànyǔ shū.",
    "en": "I bought a Chinese book.",
    "hint": "Measure word for books!",
    "es": "Compré un libro de chino.",
    "hintEs": "¡Clasificador para libros!"
  },
  {
    "level": "HSK 2",
    "before": "虽然喝了两杯咖啡，",
    "after": "还是很困。",
    "answer": "但是",
    "options": [
      "但是",
      "因为",
      "或者",
      "非常"
    ],
    "pinyin": "Suīrán hē le liǎng bēi kāfēi, dànshì háishi hěn kùn.",
    "en": "Although I drank two cups of coffee, I'm still sleepy.",
    "hint": "Pairs with 虽然 (although...).",
    "es": "Aunque bebí dos cafés, sigo con sueño.",
    "hintEs": "Hace pareja con 虽然 (aunque...)."
  },
  {
    "level": "HSK 2",
    "before": "那儿的天气",
    "after": "北京暖和多了。",
    "answer": "比",
    "options": [
      "比",
      "离",
      "从",
      "给"
    ],
    "pinyin": "Nàr de tiānqì bǐ Běijīng nuǎnhuo duō le.",
    "en": "The weather there is much warmer than Beijing.",
    "hint": "Comparison word ('than / compared to').",
    "es": "El clima allí es mucho más cálido que en Pekín.",
    "hintEs": "Palabra de comparación ('más que')."
  },
  {
    "level": "HSK 2",
    "before": "这个电影我看",
    "after": "，非常有意思！",
    "answer": "过",
    "options": [
      "过",
      "着",
      "的",
      "吧"
    ],
    "pinyin": "Zhège diànyǐng wǒ kàn guo, fēicháng yǒu yìsi!",
    "en": "I've seen this movie before, it's super interesting!",
    "hint": "Experiential particle ('have done before').",
    "es": "Ya he visto esta película, ¡es muy interesante!",
    "hintEs": "Partícula de experiencia ('haber hecho antes')."
  },
  {
    "level": "HSK 2",
    "before": "面馆",
    "after": "我们公司很近。",
    "answer": "离",
    "options": [
      "离",
      "比",
      "在",
      "往"
    ],
    "pinyin": "Miànguǎn lí wǒmen gōngsī hěn jìn.",
    "en": "The noodle shop is very close to our office.",
    "hint": "Distance word: A ___ B 很近.",
    "es": "La tienda de fideos está muy cerca de la oficina.",
    "hintEs": "Palabra de distancia: A ___ B 很近."
  },
  {
    "level": "HSK 2",
    "before": "周末过",
    "after": "太快了！",
    "answer": "得",
    "options": [
      "得",
      "的",
      "了",
      "过"
    ],
    "pinyin": "Zhōumò guò de tài kuài le!",
    "en": "The weekend goes by too fast!",
    "hint": "Degree complement particle after a verb.",
    "es": "¡El fin de semana pasa demasiado rápido!",
    "hintEs": "Partícula de complemento de grado tras un verbo."
  },
  {
    "level": "Mixed",
    "before": "学习汉语第三十天",
    "after": "！加油！",
    "answer": "打卡",
    "options": [
      "打卡",
      "摸鱼",
      "社恐",
      "外卖"
    ],
    "pinyin": "Xuéxí Hànyǔ dì sānshí tiān dǎkǎ! Jiāyóu!",
    "en": "Day 30 Chinese study check-in! Keep going!",
    "hint": "Internet slang for 'daily check-in'!",
    "es": "¡Día 30 de check-in estudiando chino! ¡Ánimo!",
    "hintEs": "¡Jerga de internet para 'check-in diario'!"
  }
];
