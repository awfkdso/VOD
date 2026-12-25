const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/604.1.14 (KHTML, like Gecko)'
const cheerio = createCheerio()

// 参照 duboku 规范的筛选器配置（key 对应 tabs 中的 ext.id）
const filterList = {
    Movie: [
        {
            key: 'sub',
            name: '分类',
            value: [
                { n: '全部', v: '' },
                { n: '喜剧片', v: 'xjp' },
                { n: '动作片', v: 'dzp' },
                { n: '爱情片', v: 'aqp' },
                { n: '科幻片', v: 'khp' },
                { n: '恐怖片', v: 'kbp' },
                { n: '惊悚片', v: 'jsp' },
                { n: '战争片', v: 'zzp' },
                { n: '剧情片', v: 'jqp' },
            ],
        },
    ],
    Tv: [
        {
            key: 'sub',
            name: '分类',
            value: [
                { n: '全部', v: '' },
                { n: '美剧', v: 'oumei' },
                { n: '韩剧', v: 'hanju' },
                { n: '日剧', v: 'riju' },
                { n: '泰剧', v: 'yataiju' },
                { n: '网剧', v: 'wangju' },
                { n: '台剧', v: 'taiju' },
                { n: '国产', v: 'neidi' },
                { n: '港剧', v: 'tvbgj' },
                { n: '英剧', v: 'yingju' },
                { n: '外剧', v: 'waiju' },
                { n: '微短剧', v: 'weiduanju' },
            ],
        },
    ],
    Zy: [
        {
            key: 'sub',
            name: '分类',
            value: [
                { n: '全部', v: '' },
                { n: '国综', v: 'guozong' },
                { n: '韩综', v: 'hanzong' },
                { n: '美综', v: 'meizong' },
            ],
        },
    ],
    Dm: [
        {
            key: 'sub',
            name: '分类',
            value: [
                { n: '全部', v: '' },
                { n: '动画', v: 'donghua' },
                { n: '日漫', v: 'riman' },
                { n: '国漫', v: 'guoman' },
                { n: '美漫', v: 'meiman' },
            ],
        },
    ],
    qita: [
        {
            key: 'sub',
            name: '分类',
            value: [
                { n: '全部', v: '' },
                { n: '记录片', v: 'Jlp' },
                { n: '经典片', v: 'Jdp' },
                { n: '经典剧', v: 'Jdj' },
                { n: '网大电影', v: 'wlp' },
                { n: '国产老电影', v: 'laodianying' },
            ],
        },
    ],
    aigcyingshi: [
        {
            key: 'sub',
            name: '分类',
            value: [
                { n: '全部', v: '' },
                { n: 'AI漫剧', v: 'aimanju' },
                { n: 'AIGC剧', v: 'aigcju' },
                { n: 'AIGC电影', v: 'aigcdianying' },
            ],
        },
    ],
}

const appConfig = {
    ver: 1,
    title: 'Auete影视',
    site: 'https://www.au325.com',
    tabs: [
        { name: '电影', ui: 1, ext: { id: 'Movie' } },
        { name: '电视剧', ui: 1, ext: { id: 'Tv' } },
        { name: '综艺', ui: 1, ext: { id: 'Zy' } },
        { name: '动漫', ui: 1, ext: { id: 'Dm' } },
        { name: '其他', ui: 1, ext: { id: 'qita' } },
        { name: 'AIGC影视', ui: 1, ext: { id: 'aigcyingshi' } },
        { name: '今日热播', ui: 1, ext: { id: 'dayhot.php', single: true } },
        { name: '连载更新', ui: 1, ext: { id: 'daynew.php', single: true } },
    ],
    filters: filterList,
}

async function getConfig() {
    return jsonify(appConfig)
}

function fixUrl(url) {
    if (!url) return ''
    if (url.startsWith('http')) return url
    if (url.startsWith('//')) return 'https:' + url
    return appConfig.site + (url.startsWith('/') ? '' : '/') + url
}

// 纯 JS 零依赖 Base64 解码
function safeBase64Decode(str) {
    if (!str) return ''
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
    let output = ''
    str = String(str).replace(/[^A-Za-z0-9+/=]/g, '').replace(/=+$/, '')
    for (
        let bc = 0, bs = 0, buffer, i = 0;
        (buffer = str.charAt(i++));
        ~buffer && ((bs = bc % 4 ? bs * 64 + buffer : buffer), bc++ % 4)
            ? (output += String.fromCharCode(255 & (bs >> ((-2 * bc) & 6))))
            : 0
    ) {
        buffer = chars.indexOf(buffer)
    }
    return output
}

// 解析 ul.threadlist 列表卡片
function parseCards(html) {
    const $ = cheerio.load(html)
    let cards = []
    let seen = new Set()

    $('ul.threadlist > li').each((_, el) => {
        const $el = $(el)
        let href = $el.attr('data-href') || $el.find('h2 a').attr('href') || $el.find('a.pic').attr('href')
        if (!href) return
        href = fixUrl(href)
        if (seen.has(href)) return

        const title = ($el.find('h2 a').attr('title') || $el.find('h2 a').text() || '').trim()
        if (!title) return

        const $img = $el.find('img').first()
        const cover = fixUrl($img.attr('data-original') || $img.attr('data-src') || $img.attr('src') || '')
        const remarks = $el.find('.hdtag').text().trim()
        const pubdate = $el.find('.update-time').text().trim()

        seen.add(href)
        cards.push({
            vod_id: $el.attr('data-tid') || href,
            vod_name: title,
            vod_pic: cover,
            vod_remarks: remarks,
            vod_pubdate: pubdate,
            ext: { url: href },
        })
    })

    return cards
}

// 1. 获取分类列表（支持筛选器 + 返回当前分类的 filters）
async function getCards(ext) {
    ext = argsify(ext)
    let { page = 1, id = 'Movie', single = false, filters = {} } = ext

    if (single && page > 1) {
        return jsonify({ list: [] })
    }

    // 读取选中的子分类路径
    let sub = (filters && filters.sub) || ext.sub || ''
    let path = sub ? `${id}/${sub}` : id

    let url = ''
    if (single) {
        url = `${appConfig.site}/${id}`
    } else {
        url = page == 1
            ? `${appConfig.site}/${path}/index.html`
            : `${appConfig.site}/${path}/index${page}.html`
    }

    let cards = []
    try {
        const { data } = await $fetch.get(url, {
            headers: {
                'User-Agent': UA,
                'Referer': `${appConfig.site}/`,
            },
        })
        cards = parseCards(data)
    } catch (err) {
        $utils.toastError(`列表加载失败: ${err.message || err}`)
    }

    return jsonify({
        list: cards,
        filters: filterList[id] || [],
    })
}

// 2. 获取详情页线路与选集
async function getTracks(ext) {
    ext = argsify(ext)
    let url = fixUrl(ext.url)
    let groups = []

    try {
        const { data } = await $fetch.get(url, {
            headers: {
                'User-Agent': UA,
                'Referer': `${appConfig.site}/`,
            },
        })

        const $ = cheerio.load(data)

        $('#player_list > div, .player_list').each((idx, block) => {
            const $block = $(block)
            const title = $block.find('h2, .title, .card-header').first().text().trim() || `线路${idx + 1}`
            let tracks = []

            $block.find('ul li a, a.btn').each((_, a) => {
                const $a = $(a)
                const href = ($a.attr('href') || '').trim()
                const name = $a.text().trim()
                if (href && name && !href.startsWith('javascript') && !href.startsWith('#')) {
                    tracks.push({
                        name: name,
                        pan: '',
                        ext: { url: fixUrl(href) },
                    })
                }
            })

            if (tracks.length > 0) {
                groups.push({ title, tracks })
            }
        })

        // 兜底匹配
        if (groups.length === 0) {
            let tracks = []
            $('a[href*="v-"], a[href*="/play/"], a[href*="video/?"]').each((_, a) => {
                const $a = $(a)
                const href = ($a.attr('href') || '').trim()
                const name = $a.text().trim()
                if (href && name && !href.startsWith('#')) {
                    tracks.push({
                        name: name,
                        pan: '',
                        ext: { url: fixUrl(href) },
                    })
                }
            })
            if (tracks.length > 0) {
                groups.push({ title: '默认线路', tracks })
            }
        }
    } catch (err) {
        $utils.toastError(`详情解析失败: ${err.message || err}`)
    }

    return jsonify({
        list: groups.length > 0 ? groups : [{ title: '暂无播放线路', tracks: [] }],
    })
}

// 3. 解析播放页真实视频流
async function getPlayinfo(ext) {
    ext = argsify(ext)
    let url = fixUrl(ext.url)

    try {
        const { data } = await $fetch.get(url, {
            headers: {
                'User-Agent': UA,
                'Referer': `${appConfig.site}/`,
            },
        })

        let videoUrl = ''

        // 方式 1：base64decode("...")
        const b64Match = data.match(/now\s*=\s*base64decode\(["']([^"']+)["']\)/i)
        if (b64Match && b64Match[1]) {
            videoUrl = safeBase64Decode(b64Match[1])
        }

        // 方式 2：海洋 CMS 标准变量 var now="..." 或 unescape("...")
        if (!videoUrl) {
            const nowMatch = data.match(/var\s+now\s*=\s*(?:unescape\()?["']([^"']+)["']\)?/)
            if (nowMatch && nowMatch[1]) {
                let candidate = nowMatch[1].includes('%') ? decodeURIComponent(nowMatch[1]) : nowMatch[1]
                if (candidate.startsWith('http')) {
                    videoUrl = candidate
                }
            }
        }

        // 方式 3：海洋 CMS 外部 playdata/*.js 文件（支持 URL 解码）
        if (!videoUrl) {
            const jsMatch = data.match(/src=["']([^"']*playdata[^"']*\.js[^"']*)["']/i)
            if (jsMatch && jsMatch[1]) {
                const jsUrl = fixUrl(jsMatch[1])
                const jsRes = await $fetch.get(jsUrl, {
                    headers: {
                        'User-Agent': UA,
                        'Referer': url,
                    },
                })
                let jsText = jsRes.data || ''
                try {
                    if (jsText.includes('%3A%2F%2F')) {
                        jsText = decodeURIComponent(jsText)
                    }
                } catch (e) {}
                const m3u8InJs = jsText.match(/https?:\/\/[^\s'"\\$<>]+\.(?:m3u8|mp4)[^\s'"\\$<>]*/i)
                if (m3u8InJs) {
                    videoUrl = m3u8InJs[0].replace(/\\\//g, '/')
                }
            }
        }

        // 方式 4：iframe 中的 url= 参数
        if (!videoUrl) {
            const iframeMatch = data.match(/<iframe[^>]+src=["'][^"']*?[?&]url=([^"'&]+)/i)
            if (iframeMatch && iframeMatch[1]) {
                let candidate = decodeURIComponent(iframeMatch[1])
                if (candidate.startsWith('http')) {
                    videoUrl = candidate
                }
            }
        }

        // 方式 5：直接匹配页面里的 m3u8 / mp4 直链
        if (!videoUrl) {
            const directMatch = data.match(/https?:\/\/[^\s'"\\<>]+\.(?:m3u8|mp4)[^\s'"\\<>]*/i)
            if (directMatch) {
                videoUrl = directMatch[0].replace(/\\\//g, '/')
            }
        }

        if (videoUrl) {
            return jsonify({
                urls: [videoUrl],
                headers: [
                    {
                        'User-Agent': UA,
                    },
                ],
            })
        } else {
            $utils.toastError('未提取到直链，需查看播放页源码')
        }
    } catch (err) {
        $utils.toastError(`播放解析失败: ${err.message || err}`)
    }

    return jsonify({ urls: [], headers: [] })
}

// 4. 搜索
async function search(ext) {
    ext = argsify(ext)
    let text = encodeURIComponent(ext.text)
    let page = ext.page || 1
    let url = `${appConfig.site}/search.php?searchword=${text}&page=${page}`

    let cards = []
    try {
        const { data } = await $fetch.get(url, {
            headers: {
                'User-Agent': UA,
                'Referer': `${appConfig.site}/`,
            },
        })

        cards = parseCards(data)

        if (cards.length === 0) {
            const $ = cheerio.load(data)
            $('.card-body .media, .list-group-item').each((_, el) => {
                const $el = $(el)
                const $a = $el.find('a[href]').first()
                const href = fixUrl($a.attr('href'))
                const title = ($a.attr('title') || $a.text() || '').trim()
                if (!href || !title || href.includes('search.php')) return
                const cover = fixUrl($el.find('img').attr('src') || '')
                cards.push({
                    vod_id: href,
                    vod_name: title,
                    vod_pic: cover,
                    vod_remarks: '',
                    ext: { url: href },
                })
            })
        }
    } catch (e) {}

    return jsonify({ list: cards })
}
