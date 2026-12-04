function unit(id, title, subtitle, landmark, rows) {
  const items = rows.map(([text,pinyin,meaning,sentence,reading,translation,note],i) => ({
    id: id + '.' + i, unitId: id, text,pinyin,meaning,sentence,reading,translation,note
  }));
  return {id,title,subtitle,landmark,theme:landmark,items};
}
export const units = [
  unit('greetings','First introductions','Meet someone on campus','Campus gate',[
    ['你好','nǐ hǎo','hello','你好，我是学生。','Nǐ hǎo, wǒ shì xuésheng.','Hello, I am a student.','你 means “you.” 好 means “good.” Together they make a greeting.'],
    ['学生','xuésheng','student','我是学生。','Wǒ shì xuésheng.','I am a student.','学 appears in words about learning. The second syllable in 学生 is usually unstressed.'],
    ['老师','lǎoshī','teacher','老师好！','Lǎoshī hǎo!','Hello, teacher!','Place a title before 好 when greeting somebody directly.'],
    ['谢谢','xièxie','thank you','谢谢老师。','Xièxie lǎoshī.','Thank you, teacher.','The same character appears twice. Listen for the lighter second syllable.'],
    ['请问','qǐngwèn','excuse me, may I ask','请问，你是老师吗？','Qǐngwèn, nǐ shì lǎoshī ma?','Excuse me, are you a teacher?','The 讠 on the left of 请 is a component associated with speech.']
  ]),
  unit('canteen','At the canteen','Choose a drink and order lunch','Dining hall',[
    ['水','shuǐ','water','我要水。','Wǒ yào shuǐ.','I would like water.','Look for the water component 氵 in other characters.'],
    ['茶','chá','tea','我喝茶。','Wǒ hē chá.','I drink tea.','The grass component 艹 sits at the top of 茶.'],
    ['米饭','mǐfàn','cooked rice','我吃米饭。','Wǒ chī mǐfàn.','I eat rice.','米 is rice grain. 饭 contains the food component 饣.'],
    ['两','liǎng','two (before a measure word)','我要两杯茶。','Wǒ yào liǎng bēi chá.','I would like two cups of tea.','Use 两 to count two items before a measure word such as 杯.'],
    ['瓶','píng','bottle','两瓶水。','Liǎng píng shuǐ.','Two bottles of water.','In 两瓶水, 瓶 tells you how the water is counted.']
  ]),
  unit('directions','Finding your way','Follow directions around campus','Library steps',[
    ['学校','xuéxiào','school','我在学校。','Wǒ zài xuéxiào.','I am at school.','学 is shared by 学校 and 学生. The second character distinguishes the place from the person.'],
    ['教室','jiàoshì','classroom','老师在教室。','Lǎoshī zài jiàoshì.','The teacher is in the classroom.','室 means a room. Its top component 宀 represents a roof.'],
    ['书店','shūdiàn','bookshop','书店在哪儿？','Shūdiàn zài nǎr?','Where is the bookshop?','书 means “book” and 店 means “shop.”'],
    ['左边','zuǒbian','left side','教室在左边。','Jiàoshì zài zuǒbian.','The classroom is on the left.','Look for 工 in the lower half of 左.'],
    ['右边','yòubian','right side','书店在右边。','Shūdiàn zài yòubian.','The bookshop is on the right.','Look for 口 in the lower half of 右.']
  ])
];
export const words = units.flatMap(u=>u.items);
export const sections = {
  reading:[
    ['老师在教室。','Where is the teacher?','In the classroom','At the bookshop','At the canteen','在 introduces the location 教室.'],
    ['我要两瓶水。','What is the order?','Two bottles of water','Two cups of tea','One bottle of water','两 counts two, 瓶 counts bottles, and 水 is water.'],
    ['书店在右边。','Which way is the bookshop?','To the right','To the left','Straight ahead','右边 means “right side.”'],
    ['我是学生。','Who is speaking?','A student','A teacher','A shopkeeper','我是 means “I am,” followed by 学生.'],
    ['我喝茶。','What does the speaker drink?','Tea','Water','Milk','喝 means “drink.” 茶 identifies the drink.'],
    ['请问，你是老师吗？','What is the speaker asking?','Are you a teacher?','Where is the classroom?','Would you like tea?','吗 turns 你是老师 into a yes-or-no question.']
  ],
  listening:[
    ['老师','Who did you hear?','Teacher','Student','Friend','老师 (lǎoshī) means “teacher.”'],
    ['水','Choose the meaning.','Water','Tea','Rice','水 (shuǐ) means “water.”'],
    ['学校','Which place did you hear?','School','Bookshop','Classroom','学校 (xuéxiào) means “school.”'],
    ['谢谢','Choose the expression.','Thank you','Hello','May I ask','谢谢 (xièxie) expresses thanks.'],
    ['茶','Which drink did you hear?','Tea','Water','Milk','茶 (chá) means “tea.”'],
    ['书店','Which place did you hear?','Bookshop','Dining hall','School','书店 (shūdiàn) is a bookshop.']
  ]
};


// The release snapshot works offline. Production refreshes the same course from Supabase.
export function applyCampus(data){
  if(!Array.isArray(data?.units)||!data.units.length||!data.sections?.reading?.length||!data.sections?.listening?.length)return;
  // Legacy cards use HTML templates. Accept only plain course copy and stable route IDs.
  const safe=value=>typeof value==='string'?!/[<>]/.test(value):
    value && typeof value==='object'?Object.values(value).every(safe):true;
  if(!safe(data)||!data.units.every(u=>/^[a-z0-9-]+$/.test(u.id)&&Array.isArray(u.items)&&u.items.length===5))return;
  units.splice(0,units.length,...data.units);
  words.splice(0,words.length,...units.flatMap(u=>u.items));
  Object.assign(sections,data.sections);
}
