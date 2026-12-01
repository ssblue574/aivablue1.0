import type { LocalizedProductDefinition, MakerStage } from './types';

export const generateMilestones = (): LocalizedProductDefinition[] => {
    const MILESTONE_DATA = [
        // 1970s
        { year: 1972, name: 'HP-35', brand: 'HP', category: { en: 'Calculator', zh: '计算器' }, inventor: 'Bill Hewlett', price: '$395', impact: { en: 'First scientific pocket calculator, replaced slide rules', zh: '首款科学口袋计算器，取代了计算尺' } },
        { year: 1975, name: 'Altair 8800', brand: 'MITS', category: { en: 'Computer', zh: '电脑' }, inventor: 'Ed Roberts', price: '$439', impact: { en: 'Sparked the personal computer revolution, inspired Apple and Microsoft', zh: '点燃了个人电脑革命，启发了苹果和微软' } },
        { year: 1976, name: 'Apple I', brand: 'Apple', category: { en: 'Computer', zh: '电脑' }, inventor: 'Steve Wozniak', price: '$666.66', impact: { en: 'Birth of Apple Computer, hand-built by Woz', zh: '苹果电脑诞生，由沃兹亲手打造' } },
        { year: 1977, name: 'Apple II', brand: 'Apple', category: { en: 'Computer', zh: '电脑' }, inventor: 'Steve Wozniak, Steve Jobs', price: '$1,298', impact: { en: 'First mass-produced personal computer, created the PC industry', zh: '首款量产个人电脑，创造了PC产业' } },
        { year: 1977, name: 'Atari 2600', brand: 'Atari', category: { en: 'Gaming', zh: '游戏' }, inventor: 'Jay Miner', price: '$199', impact: { en: 'Popularized home video gaming, sold 30M+ units', zh: '普及了家用电子游戏，销量超3000万' } },
        { year: 1978, name: 'Space Invaders', brand: 'Taito', category: { en: 'Gaming', zh: '游戏' }, inventor: 'Tomohiro Nishikado', price: '¥100/play', impact: { en: 'Created the shoot-em-up genre, caused coin shortage in Japan', zh: '开创了射击游戏类型，在日本引发硬币短缺' } },
        // 1980s
        { year: 1980, name: 'Pac-Man', brand: 'Namco', category: { en: 'Gaming', zh: '游戏' }, inventor: 'Toru Iwatani', price: '¥100/play', impact: { en: 'First gaming mascot, $2.5B revenue in first year', zh: '首个游戏吉祥物，首年收入25亿美元' } },
        { year: 1981, name: 'IBM PC', brand: 'IBM', category: { en: 'Computer', zh: '电脑' }, inventor: 'Don Estridge', price: '$1,565', impact: { en: 'Set the standard for PC architecture, spawned clone industry', zh: '确立了PC架构标准，催生了兼容机产业' } },
        { year: 1982, name: 'Commodore 64', brand: 'Commodore', category: { en: 'Computer', zh: '电脑' }, inventor: 'Chuck Peddle', price: '$595', impact: { en: 'Best-selling single computer model ever, 17M units', zh: '史上最畅销单一电脑型号，销量1700万' } },
        { year: 1982, name: 'CD Player', brand: 'Sony/Philips', category: { en: 'Audio', zh: '音频' }, inventor: 'Sony & Philips', price: '$1,000', impact: { en: 'Killed vinyl, digital audio revolution begins', zh: '终结了黑胶时代，数字音频革命开始' } },
        { year: 1983, name: 'Motorola DynaTAC', brand: 'Motorola', category: { en: 'Mobile', zh: '手机' }, inventor: 'Martin Cooper', price: '$3,995', impact: { en: 'First commercial mobile phone, the brick phone', zh: '首款商用手机，砖头机的鼻祖' } },
        { year: 1984, name: 'Tetris', brand: 'Electronika', category: { en: 'Gaming', zh: '游戏' }, inventor: 'Alexey Pajitnov', price: 'Free', impact: { en: 'Most ported game ever, 500M+ copies sold', zh: '史上移植最多的游戏，销量超5亿' } },
        { year: 1985, name: 'NES', brand: 'Nintendo', category: { en: 'Gaming', zh: '游戏' }, inventor: 'Masayuki Uemura', price: '$199', impact: { en: 'Revived gaming industry after 1983 crash, sold 62M units', zh: '1983年崩盘后复兴了游戏产业，销量6200万' } },
        { year: 1985, name: 'Windows 1.0', brand: 'Microsoft', category: { en: 'Software', zh: '软件' }, inventor: 'Bill Gates', price: '$99', impact: { en: 'Started Microsoft dominance in OS market', zh: '开启了微软在操作系统市场的统治' } },
        { year: 1986, name: 'Pixar Image Computer', brand: 'Pixar', category: { en: 'Computer', zh: '电脑' }, inventor: 'Ed Catmull', price: '$135,000', impact: { en: 'Pioneered CGI in film, led to Toy Story', zh: '开创了电影CGI技术，催生了《玩具总动员》' } },
        { year: 1987, name: 'Canon EOS', brand: 'Canon', category: { en: 'Camera', zh: '相机' }, inventor: 'Canon Team', price: '$650', impact: { en: 'First fully electronic SLR mount, still used today', zh: '首款全电子单反卡口，沿用至今' } },
        { year: 1988, name: 'NeXT Computer', brand: 'NeXT', category: { en: 'Computer', zh: '电脑' }, inventor: 'Steve Jobs', price: '$6,500', impact: { en: 'Created at CERN, became foundation of macOS', zh: '在CERN诞生，成为macOS的基础' } },
        // 1990s
        { year: 1990, name: 'World Wide Web', brand: 'CERN', category: { en: 'Internet', zh: '互联网' }, inventor: 'Tim Berners-Lee', price: 'Free', impact: { en: 'Changed human civilization, connected the world', zh: '改变了人类文明，连接了整个世界' } },
        { year: 1991, name: 'PowerBook', brand: 'Apple', category: { en: 'Laptop', zh: '笔记本' }, inventor: 'Apple Team', price: '$2,299', impact: { en: 'Defined modern laptop form factor with palm rest', zh: '定义了现代笔记本形态，首创掌托设计' } },
        { year: 1993, name: 'Mosaic', brand: 'NCSA', category: { en: 'Software', zh: '软件' }, inventor: 'Marc Andreessen', price: 'Free', impact: { en: 'First popular web browser, made internet accessible', zh: '首款流行网页浏览器，让互联网触手可及' } },
        { year: 1994, name: 'PlayStation', brand: 'Sony', category: { en: 'Gaming', zh: '游戏' }, inventor: 'Ken Kutaragi', price: '$299', impact: { en: 'Made gaming mainstream, sold 102M units', zh: '让游戏成为主流，销量1.02亿' } },
        { year: 1995, name: 'Windows 95', brand: 'Microsoft', category: { en: 'Software', zh: '软件' }, inventor: 'Bill Gates', price: '$209', impact: { en: 'Start button, taskbar, plug and play changed computing', zh: '开始按钮、任务栏、即插即用改变了计算' } },
        { year: 1996, name: 'Palm Pilot', brand: 'Palm', category: { en: 'PDA', zh: 'PDA' }, inventor: 'Jeff Hawkins', price: '$299', impact: { en: 'First successful PDA, ancestor of smartphones', zh: '首款成功的PDA，智能手机的祖先' } },
        { year: 1996, name: 'Nintendo 64', brand: 'Nintendo', category: { en: 'Gaming', zh: '游戏' }, inventor: 'Genyo Takeda', price: '$199', impact: { en: 'First 3D analog stick, Super Mario 64 changed gaming', zh: '首个3D摇杆，《超级马里奥64》改变了游戏' } },
        { year: 1997, name: 'DVD Player', brand: 'Various', category: { en: 'Video', zh: '视频' }, inventor: 'DVD Forum', price: '$600', impact: { en: 'Killed VHS, enabled home theater revolution', zh: '终结了VHS，开启了家庭影院革命' } },
        { year: 1998, name: 'iMac G3', brand: 'Apple', category: { en: 'Computer', zh: '电脑' }, inventor: 'Jony Ive', price: '$1,299', impact: { en: 'Saved Apple, made computers colorful and fun', zh: '拯救了苹果，让电脑变得多彩有趣' } },
        { year: 1998, name: 'Google Search', brand: 'Google', category: { en: 'Internet', zh: '互联网' }, inventor: 'Larry Page, Sergey Brin', price: 'Free', impact: { en: 'Organized the world information, $1.5T company', zh: '整理了全球信息，市值1.5万亿美元' } },
        { year: 1999, name: 'BlackBerry 850', brand: 'RIM', category: { en: 'Mobile', zh: '手机' }, inventor: 'Mike Lazaridis', price: '$399', impact: { en: 'Created mobile email addiction, Obama favorite', zh: '创造了移动邮件成瘾，奥巴马的最爱' } },
        { year: 1999, name: 'TiVo', brand: 'TiVo', category: { en: 'Video', zh: '视频' }, inventor: 'Jim Barton', price: '$499', impact: { en: 'Invented DVR, time-shifted TV viewing', zh: '发明了DVR，让电视观看不再受时间限制' } },
        // 2000s
        { year: 2000, name: 'PlayStation 2', brand: 'Sony', category: { en: 'Gaming', zh: '游戏' }, inventor: 'Ken Kutaragi', price: '$299', impact: { en: 'Best-selling console ever at 155M units, DVD player', zh: '史上最畅销主机1.55亿台，兼作DVD播放器' } },
        { year: 2001, name: 'iPod', brand: 'Apple', category: { en: 'Audio', zh: '音频' }, inventor: 'Tony Fadell', price: '$399', impact: { en: '1000 songs in your pocket, killed the CD', zh: '口袋里的1000首歌，终结了CD时代' } },
        { year: 2001, name: 'Xbox', brand: 'Microsoft', category: { en: 'Gaming', zh: '游戏' }, inventor: 'Seamus Blackley', price: '$299', impact: { en: 'Microsoft enters gaming, Halo changed FPS', zh: '微软进军游戏，《光环》改变了FPS' } },
        { year: 2001, name: 'Wikipedia', brand: 'Wikimedia', category: { en: 'Internet', zh: '互联网' }, inventor: 'Jimmy Wales', price: 'Free', impact: { en: 'Democratized knowledge, 60M+ articles', zh: '知识民主化，文章超6000万' } },
        { year: 2003, name: 'iTunes Store', brand: 'Apple', category: { en: 'Software', zh: '软件' }, inventor: 'Steve Jobs', price: '$0.99/song', impact: { en: 'Legalized digital music, saved music industry', zh: '让数字音乐合法化，拯救了音乐产业' } },
        { year: 2004, name: 'Facebook', brand: 'Facebook', category: { en: 'Internet', zh: '互联网' }, inventor: 'Mark Zuckerberg', price: 'Free', impact: { en: 'Connected 3B people, changed social interaction', zh: '连接了30亿人，改变了社交方式' } },
        { year: 2004, name: 'Nintendo DS', brand: 'Nintendo', category: { en: 'Gaming', zh: '游戏' }, inventor: 'Satoru Iwata', price: '$149', impact: { en: 'Dual screen gaming, 154M units sold', zh: '双屏游戏，销量1.54亿' } },
        { year: 2005, name: 'YouTube', brand: 'YouTube', category: { en: 'Internet', zh: '互联网' }, inventor: 'Chad Hurley, Steve Chen', price: 'Free', impact: { en: 'Broadcast yourself, 2B+ monthly users', zh: '人人都是主播，月活超20亿' } },
        { year: 2005, name: 'Xbox 360', brand: 'Microsoft', category: { en: 'Gaming', zh: '游戏' }, inventor: 'J Allard', price: '$299', impact: { en: 'First HD console, Xbox Live changed online gaming', zh: '首款高清主机，Xbox Live改变了在线游戏' } },
        { year: 2006, name: 'Wii', brand: 'Nintendo', category: { en: 'Gaming', zh: '游戏' }, inventor: 'Shigeru Miyamoto', price: '$249', impact: { en: 'Motion control gaming, 101M units, reached non-gamers', zh: '体感游戏，销量1.01亿，触及非玩家群体' } },
        { year: 2006, name: 'Twitter', brand: 'Twitter', category: { en: 'Internet', zh: '互联网' }, inventor: 'Jack Dorsey', price: 'Free', impact: { en: '140 characters changed news, revolutions started here', zh: '140字改变了新闻，革命从这里开始' } },
        { year: 2007, name: 'Kindle', brand: 'Amazon', category: { en: 'E-Reader', zh: '电子书' }, inventor: 'Jeff Bezos', price: '$399', impact: { en: 'Made ebooks mainstream, disrupted publishing', zh: '让电子书成为主流，颠覆了出版业' } },
        { year: 2008, name: 'App Store', brand: 'Apple', category: { en: 'Software', zh: '软件' }, inventor: 'Steve Jobs', price: 'Free', impact: { en: 'Created $500B app economy, there is an app for that', zh: '创造了5000亿美元的App经济' } },
        { year: 2008, name: 'MacBook Air', brand: 'Apple', category: { en: 'Laptop', zh: '笔记本' }, inventor: 'Jony Ive', price: '$1,799', impact: { en: 'Fits in an envelope, defined ultrabook category', zh: '装进信封里，定义了超极本品类' } },
        { year: 2008, name: 'Android', brand: 'Google', category: { en: 'Software', zh: '软件' }, inventor: 'Andy Rubin', price: 'Free', impact: { en: '3B+ devices, most popular OS on Earth', zh: '设备超30亿，地球上最流行的操作系统' } },
        { year: 2009, name: 'Bitcoin', brand: 'Bitcoin', category: { en: 'Crypto', zh: '加密货币' }, inventor: 'Satoshi Nakamoto', price: '$0.001', impact: { en: 'Created cryptocurrency, $1T+ market cap', zh: '创造了加密货币，市值超1万亿美元' } },
        // 2010s
        { year: 2010, name: 'iPad', brand: 'Apple', category: { en: 'Tablet', zh: '平板' }, inventor: 'Steve Jobs', price: '$499', impact: { en: 'Created tablet market, post-PC era begins', zh: '创造了平板市场，后PC时代开始' } },
        { year: 2010, name: 'Instagram', brand: 'Instagram', category: { en: 'Internet', zh: '互联网' }, inventor: 'Kevin Systrom', price: 'Free', impact: { en: 'Made everyone a photographer, 2B users', zh: '让人人都成为摄影师，用户20亿' } },
        { year: 2011, name: 'Siri', brand: 'Apple', category: { en: 'AI', zh: 'AI' }, inventor: 'Apple Team', price: 'Built-in', impact: { en: 'First mainstream voice assistant, started AI assistants', zh: '首个主流语音助手，开启了AI助手时代' } },
        { year: 2012, name: 'Tesla Model S', brand: 'Tesla', category: { en: 'EV', zh: '电动车' }, inventor: 'Elon Musk', price: '$57,400', impact: { en: 'Made EVs desirable, forced industry to go electric', zh: '让电动车变得令人向往，迫使行业电动化' } },
        { year: 2012, name: 'Oculus Rift DK1', brand: 'Oculus', category: { en: 'VR', zh: 'VR' }, inventor: 'Palmer Luckey', price: '$300', impact: { en: 'Revived VR industry, acquired by Facebook for $2B', zh: '复兴了VR产业，被Facebook以20亿美元收购' } },
        { year: 2013, name: 'PlayStation 4', brand: 'Sony', category: { en: 'Gaming', zh: '游戏' }, inventor: 'Mark Cerny', price: '$399', impact: { en: '117M units, dominated generation, great exclusives', zh: '销量1.17亿，统治了这一世代' } },
        { year: 2014, name: 'Amazon Echo', brand: 'Amazon', category: { en: 'Smart Home', zh: '智能家居' }, inventor: 'Amazon Lab126', price: '$179', impact: { en: 'Created smart speaker category, Alexa everywhere', zh: '创造了智能音箱品类，Alexa无处不在' } },
        { year: 2015, name: 'Apple Watch', brand: 'Apple', category: { en: 'Wearable', zh: '可穿戴' }, inventor: 'Jony Ive', price: '$349', impact: { en: 'Most successful smartwatch, health monitoring mainstream', zh: '最成功的智能手表，让健康监测成为主流' } },
        { year: 2016, name: 'AirPods', brand: 'Apple', category: { en: 'Audio', zh: '音频' }, inventor: 'Apple Team', price: '$159', impact: { en: 'Killed the headphone jack, TWS earbuds everywhere', zh: '杀死了耳机孔，真无线耳机无处不在' } },
        { year: 2016, name: 'Pokemon Go', brand: 'Niantic', category: { en: 'Gaming', zh: '游戏' }, inventor: 'John Hanke', price: 'Free', impact: { en: 'First mainstream AR game, $6B revenue', zh: '首款主流AR游戏，收入60亿美元' } },
        { year: 2017, name: 'Nintendo Switch', brand: 'Nintendo', category: { en: 'Gaming', zh: '游戏' }, inventor: 'Shinya Takahashi', price: '$299', impact: { en: 'Hybrid console revolution, 140M+ units', zh: '混合主机革命，销量超1.4亿' } },
        { year: 2017, name: 'iPhone X', brand: 'Apple', category: { en: 'Mobile', zh: '手机' }, inventor: 'Jony Ive', price: '$999', impact: { en: 'Face ID, notch design, killed home button', zh: 'Face ID、刘海设计，杀死了Home键' } },
        // 2020s
        { year: 2020, name: 'PlayStation 5', brand: 'Sony', category: { en: 'Gaming', zh: '游戏' }, inventor: 'Mark Cerny', price: '$499', impact: { en: 'Fastest selling console, SSD revolution', zh: '最快销售的主机，SSD革命' } },
        { year: 2020, name: 'Zoom', brand: 'Zoom', category: { en: 'Software', zh: '软件' }, inventor: 'Eric Yuan', price: 'Free', impact: { en: 'Pandemic essential, changed remote work forever', zh: '疫情必需品，永远改变了远程工作' } },
        { year: 2022, name: 'ChatGPT', brand: 'OpenAI', category: { en: 'AI', zh: 'AI' }, inventor: 'OpenAI Team', price: 'Free', impact: { en: 'AI goes mainstream, fastest growing app ever', zh: 'AI走向主流，史上增长最快的应用' } },
        { year: 2023, name: 'Vision Pro', brand: 'Apple', category: { en: 'Spatial', zh: '空间计算' }, inventor: 'Apple Team', price: '$3,499', impact: { en: 'Spatial computing begins, most advanced headset', zh: '空间计算开始，最先进的头显设备' } },
    ];

    // Keep the other archive images at their original indices.
    const IMAGES = [
        undefined,
        'https://images.unsplash.com/photo-1611532736597-de2d4265fba3?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1510557880182-3d4d3cba35a5?auto=format&fit=crop&w=800&q=80',
        undefined,
        'https://images.unsplash.com/photo-1531525645387-7f14be1bdbbd?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1617802690992-15d93263d3a9?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1551103782-8ab07afd45c1?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1606107557195-0e29a4b5b4aa?auto=format&fit=crop&w=800&q=80',
    ];

    return MILESTONE_DATA.map((m, idx) => ({
        id: `milestone_${m.year}_${idx}`,
        ...(IMAGES[idx % IMAGES.length] ? { imageUrl: IMAGES[idx % IMAGES.length] } : {}),
        launchDate: `${m.year}-01-01`,
        isClassic: true,
        stage: 'enterprise' as MakerStage,
        locales: {
            en: {
                name: m.name,
                brand: m.brand,
                category: m.category.en,
                priceEstimate: m.price,
                description: `A legendary ${m.category.en.toLowerCase()} that changed the world.`,
                buyingChannel: 'History',
                tags: ['Classic', 'Milestone', m.category.en],
                detail: { gallery: [], highlights: [], shipping: `${m.year}`, warranty: 'Expired', specs: [] },
                inventor: m.inventor,
                originalPrice: m.price,
                legacyImpact: m.impact.en,
                historicalNews: [
                    { date: `${m.year}-01-01`, headline: `${m.brand} launches ${m.name}`, source: 'Tech Archives' }
                ]
            },
            zh: {
                name: m.name,
                brand: m.brand,
                category: m.category.zh,
                priceEstimate: m.price,
                description: `改变世界的传奇${m.category.zh}。`,
                buyingChannel: '历史',
                tags: ['经典', '里程碑', m.category.zh],
                detail: { gallery: [], highlights: [], shipping: `${m.year}`, warranty: '已过保', specs: [] },
                inventor: m.inventor,
                originalPrice: m.price,
                legacyImpact: m.impact.zh,
                historicalNews: [
                    { date: `${m.year}-01-01`, headline: `${m.brand} 发布 ${m.name}`, source: '科技档案' }
                ]
            }
        }
    }));
};
