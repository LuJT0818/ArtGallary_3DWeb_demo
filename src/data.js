/**
 * The five masterpieces hanging in the Salle d'Honneur.
 * All images are open-access (CC0) files from The Metropolitan Museum of Art.
 * The museum "Aurélia" and its galleries are an imagined setting for this demo.
 *
 * Editable fields (mirrored in the admin atelier): image, title, tagline,
 * lead, body, linkName, linkUrl. The remaining keys drive the 3D hanging.
 */
export const artworks = [
  {
    slug: 'madame-x',
    index: 0,
    title: 'X 夫人',
    image: './artworks/sargent.jpg',
    thumb: './artworks/sargent-thumb.jpg',
    imageAspect: 948 / 1800,
    glow: '#6c3b26',
    tagline: '一袭黑缎，让整个巴黎屏住呼吸。',
    lead: '1884 年的巴黎沙龙上，这幅肖像让全城侧目，也几乎毁掉画中人的名声。萨金特以灰褐色调衬托一袭墨黑缎裙，让加特罗夫人的侧影如一柄刚刚出鞘的利刃。',
    body: [
      '维尔吉妮·阿梅莉·阿韦尼奥·加特罗是当时巴黎社交界最著名的美国美人。萨金特没有把她画成温顺的社交名媛：她侧身而立，下颌微抬，目光越过画外，苍白如瓷的肌肤与黑裙形成近乎挑衅的对照。',
      '最初的版本里，她的一侧肩带滑落肩头，舆论哗然。萨金特后来将肩带改回肩上，风波却未平息。他次年移居伦敦，而这幅“失败之作”最终成为十九世纪肖像画最锋利的注脚——关于目光、欲望与体面。',
    ],
    linkName: 'The Metropolitan Museum of Art',
    linkUrl: 'https://www.metmuseum.org/art/collection/search/12127',
    position: { x: 0.3, y: 3.38, w: 1.72 },
    frameWidth: 0.28,
  },
  {
    slug: 'young-woman-with-a-water-pitcher',
    index: 1,
    title: '持水壶的年轻女子',
    image: './artworks/vermeer.jpg',
    thumb: './artworks/vermeer-thumb.jpg',
    imageAspect: 1603 / 1800,
    glow: '#2b4050',
    tagline: '清晨的光，停在一只铜壶的弧面上。',
    lead: '一扇半开的窗、一方蓝头巾、一只盛着清水的铜壶。维米尔把最寻常的清晨，凝成了一个几乎能听见呼吸的瞬间。',
    body: [
      '年轻的女子站在窗前，一手握住窗框，一手扶着铜壶的提手。光线从左侧漫进来，依次掠过她的脸颊、白领与蓝色围裙，最后落在桌上那块东方织毯的红色花纹里。',
      '维米尔一生只留下三十余幅作品，却把“安静”推向了极致。墙上的地图、椅背上的狮首、首饰盒与珍珠，都在极简的构图中各安其位。这里没有故事发生，只有光在缓慢移动。',
    ],
    linkName: 'The Metropolitan Museum of Art',
    linkUrl: 'https://www.metmuseum.org/art/collection/search/437881',
    position: { x: 3.56, y: 3.5, w: 2.12 },
    frameWidth: 0.27,
  },
  {
    slug: 'the-death-of-socrates',
    index: 2,
    title: '苏格拉底之死',
    image: './artworks/david.jpg',
    thumb: './artworks/david-thumb.jpg',
    imageAspect: 1800 / 1191,
    glow: '#5a2419',
    tagline: '在毒芹汁递到手中的一瞬，他仍在谈论灵魂。',
    lead: '公元前 399 年，苏格拉底被雅典法庭判处死刑。大卫没有描绘死亡，而是描绘了临终前最清醒、最坚定的一刻。',
    body: [
      '苏格拉底坐在床榻上，脊背笔直，一只手伸向狱卒递来的毒芹汁，另一只手仍高高举起，向门徒讲述灵魂不朽。年轻的门徒们或掩面、或垂首，悲痛如潮水般包围着他，却无法撼动他的平静。',
      '这幅画完成于 1787 年，两年后法国大革命爆发。大卫以雕塑般的清晰轮廓、克制的色彩和舞台式的构图，把一位哲学家的死亡变成了关于理性与自由的宣言。此后两百年，它始终悬挂在关于“知识分子”的定义旁边。',
    ],
    linkName: 'The Metropolitan Museum of Art',
    linkUrl: 'https://www.metmuseum.org/art/collection/search/436105',
    position: { x: 7.6, y: 3.44, w: 3.42 },
    frameWidth: 0.28,
  },
  {
    slug: 'wheat-field-with-cypresses',
    index: 3,
    title: '麦田与柏树',
    image: './artworks/vangogh.jpg',
    thumb: './artworks/vangogh-thumb.jpg',
    imageAspect: 1800 / 1428,
    glow: '#6b5320',
    tagline: '天空在旋转，柏树像绿色火焰一样向上升腾。',
    lead: '圣雷米疗养院的窗外，是一片被烈日晒得发白的麦田。梵高把眼前的风景，画成了一场色彩的旋风。',
    body: [
      '金黄的麦浪从前景翻涌而过，绿色的柏树如一簇火焰刺向天空。云朵被画成漩涡，山峦像呼吸一样起伏——这不是对自然的摹写，而是梵高内心节奏的外化。',
      '1889 年夏天，他在圣雷米写下这批风景。“我脑中装着这片麦田和柏树已经很久了，”他写信给弟弟提奥，“我想用它们说出一些关于生命的东西。”一年后，他离开了这个世界，而这些线条仍在画布上不停旋转。',
    ],
    linkName: 'The Metropolitan Museum of Art',
    linkUrl: 'https://www.metmuseum.org/art/collection/search/436535',
    position: { x: 11.66, y: 3.42, w: 2.58 },
    frameWidth: 0.27,
  },
  {
    slug: 'aristotle-with-a-bust-of-homer',
    index: 4,
    title: '亚里士多德凝视荷马胸像',
    image: './artworks/rembrandt.jpg',
    thumb: './artworks/rembrandt-thumb.jpg',
    imageAspect: 1707 / 1800,
    glow: '#4a2f11',
    tagline: '权力、荣耀与诗，在暗影里的一次对视。',
    lead: '亚里士多德的手抚着盲诗人荷马的胸像，黑色的眼眸却望向虚空。伦勃朗让一位哲学家在荣耀与永恒之间，沉默了整整一秒。',
    body: [
      '亚里士多德身穿学者长袍，头戴宽檐帽，腰间垂着亚历山大赠予他的金链，链上坠着征服者的头像。他的一只手搭在荷马胸像的头顶，另一只手收在身前——那是思考者的姿势，也是告别者的姿势。',
      '伦勃朗没有画出任何背景，只有近乎吞噬一切的黑。光从画外照进来，落在亚里士多德的额头、鼻梁、手背与荷马的眼窝上。几百年过去，画中人仍在权衡：帝王的金链会褪色，盲诗人的歌却留了下来。',
    ],
    linkName: 'The Metropolitan Museum of Art',
    linkUrl: 'https://www.metmuseum.org/art/collection/search/437394',
    position: { x: 15.3, y: 3.48, w: 2.24 },
    frameWidth: 0.28,
  },
];

export const ART_COUNT = artworks.length;
