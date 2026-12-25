const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/604.1.14 (KHTML, like Gecko)'
const cheerio = createCheerio()

const appConfig = {
    ver: 1,
    title: 'missav',
    site: 'https://missav.ai',
    tabs: [
        { name: '最近更新', ui: 1, ext: { id: 'cn/new' } },
        { name: '中文字幕', ui: 1, ext: { id: 'cn/chinese-subtitle' } },
        { name: '新作上市', ui: 1, ext: { id: 'cn/release' } },
        { name: '无码流出', ui: 1, ext: { id: 'cn/uncensored-leak' } },
        { name: '今日热门', ui: 1, ext: { id: 'cn/today-hot' } },
        { name: '本周热门', ui: 1, ext: { id: 'cn/weekly-hot' } },
        { name: '本月热门', ui: 1, ext: { id: 'cn/monthly-hot' } },
        { name: 'VR', ui: 1, ext: { id: 'cn/genres/VR' } },
        { name: 'FC2', ui: 1, ext: { id: 'cn/fc2' } },
        { name: '麻豆传媒', ui: 1, ext: { id: 'cn/madou' } },
        { name: '首页聚合', ui: 1, ext: { id: 'cn' } },
    ],
}

async function getConfig() {
    return jsonify(appConfig)
}

function isCF(data) {
    if (!data) return true
    return (
        data.includes('Just a moment') ||
        data.includes('请稍候') ||
        data.includes('cf-browser-verification') ||
        data.includes('Attention Required')
    )
}

function unpack(p, a, c, k) {
    const e = function (c) {
        return (c < a ? '' : e(parseInt(c / a))) + ((c = c % a) > 35 ? String.fromCharCode(c + 29) : c.toString(36))
    }
    while (c--) {
        if (k[c]) {
            p = p.replace(new RegExp('\\b' + e(c) + '\\b', 'g'), k[c])
        }
    }
    return p
}

function parseCards(data) {
    const $ = cheerio.load(data)
    let cards = []
    let seen = new Set()

    $('.thumbnail').each((_, el) => {
        const $el = $(el)
        // 严格匹配视频标题链接，过滤广告和女优卡片
        const $titleLink = $el.find('a.text-secondary').first()
        let href = $titleLink.attr('href')
        if (!href) return

        if (!href.startsWith('http')) {
            href = appConfig.site + (href.startsWith('/') ? '' : '/') + href
        }

        // 过滤外链广告和非视频详情页
        if (!href.startsWith(appConfig.site)) return
        if (/\/(actresses|genres|makers|tags|search|saved)\b/.test(href)) return
        if (seen.has(href)) return

        const title = $titleLink.text().trim().replace(/\s+/g, ' ')
        if (!title || title === 'NaN') return

        const $img = $el.find('img').first()
        const cover = $img.attr('data-src') || $img.attr('src') || ''
        if (!cover || cover.startsWith('data:')) return

        const remarks = $el.find('.left-1').text().trim()
        const duration = $el.find('.right-1').text().trim()

        seen.add(href)
        cards.push({
            vod_id: href,
            vod_name: title,
            vod_pic: cover,
            vod_remarks: remarks,
            vod_duration: duration,
            ext: { url: href },
        })
    })

    return cards
}

async function getCards(ext) {
    ext = argsify(ext)
    let { page = 1, id = 'cn/new' } = ext

    // 首页聚合不支持翻页，第2页起直接返回空避免重复
    if (id === 'cn' && page > 1) {
        return jsonify({ list: [] })
    }

    let url = id === 'cn'
        ? `${appConfig.site}/cn`
        : `${appConfig.site}/${id}?page=${page}`

    let cards = []
    try {
        const { data } = await $fetch.get(url, {
            headers: {
                'User-Agent': UA,
                'Referer': `${appConfig.site}/`,
            },
        })

        if (isCF(data)) {
            $utils.openSafari(url, UA)
            return jsonify({ list: [] })
        }

        cards = parseCards(data)
    } catch (err) {
        $utils.toastError(`列表加载失败: ${err.message || err}`)
    }

    return jsonify({ list: cards })
}

async function getTracks(ext) {
    ext = argsify(ext)
    let url = ext.url
    if (!url.startsWith('http')) {
        url = appConfig.site + (url.startsWith('/') ? '' : '/') + url
    }

    let tracks = []
    try {
        const { data } = await $fetch.get(url, {
            headers: {
                'User-Agent': UA,
                'Referer': `${appConfig.site}/`,
            },
        })

        if (isCF(data)) {
            $utils.openSafari(url, UA)
            return jsonify({ list: [{ title: '默认分组', tracks: [] }] })
        }

        let playlistUrl = ''

        const evalRegex = /eval\(function\(p,a,c,k,e,d\)\{[\s\S]*?\}\('((?:[^'\\]|\\.)*)',\s*(\d+),\s*(\d+),\s*'((?:[^'\\]|\\.)*)'\.split\('\|'\)/g
        let match
        while ((match = evalRegex.exec(data)) !== null) {
            try {
                const p = match[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\')
                const k = match[4].split('|')
                const unpacked = unpack(p, parseInt(match[2]), parseInt(match[3]), k)
                const m3u8Match = unpacked.match(/https?:\/\/[^\s'"]+\.m3u8/)
                if (m3u8Match) {
                    playlistUrl = m3u8Match[0]
                    break
                }
            } catch (e) {}
        }

        if (!playlistUrl) {
            const directMatch = data.match(/https?:\/\/[^\s'"\\]+playlist\.m3u8/)
            if (directMatch) {
                playlistUrl = directMatch[0].replace(/\\/g, '')
            }
        }

        if (!playlistUrl) {
            const uuidMatch = data.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\\?\/seek/i)
            if (uuidMatch && uuidMatch[1]) {
                playlistUrl = `https://surrit.com/${uuidMatch[1]}/playlist.m3u8`
            }
        }

        if (playlistUrl) {
            const basePrefix = playlistUrl.substring(0, playlistUrl.lastIndexOf('/') + 1)
            try {
                const { data: m3u8Data } = await $fetch.get(playlistUrl, {
                    headers: {
                        'User-Agent': UA,
                        'Referer': `${appConfig.site}/`,
                        'Origin': appConfig.site,
                    },
                })

                const lines = m3u8Data.split('\n').map((l) => l.trim()).filter(Boolean)
                const subStreams = lines.filter((line) => !line.startsWith('#') && line.includes('.m3u8'))

                const parsedStreams = subStreams.map((line) => {
                    const name = line.replace('/video.m3u8', '').replace('.m3u8', '')
                    const num = parseInt(name.replace(/\D/g, ''), 10) || 0
                    const streamUrl = line.startsWith('http') ? line : basePrefix + line
                    return { name, num, url: streamUrl }
                })

                // 按清晰度从高到低排序
                parsedStreams.sort((a, b) => b.num - a.num)

                parsedStreams.forEach((item) => {
                    tracks.push({
                        name: item.name,
                        pan: '',
                        ext: { url: item.url },
                    })
                })
            } catch (e) {}

            tracks.push({
                name: '自动',
                pan: '',
                ext: { url: playlistUrl },
            })
        } else {
            $utils.toastError('未解析到视频地址')
        }
    } catch (err) {
        $utils.toastError(`详情解析失败: ${err.message || err}`)
    }

    return jsonify({
        list: [{ title: '默认分组', tracks }],
    })
}

async function getPlayinfo(ext) {
    ext = argsify(ext)
    return jsonify({
        urls: [ext.url],
        headers: [
            {
                'User-Agent': UA,
                'Referer': `${appConfig.site}/`,
                'Origin': appConfig.site,
            },
        ],
    })
}

async function search(ext) {
    ext = argsify(ext)
    let text = encodeURIComponent(ext.text)
    let page = ext.page || 1
    let url = `${appConfig.site}/cn/search/${text}?page=${page}`

    let cards = []
    try {
        const { data } = await $fetch.get(url, {
            headers: {
                'User-Agent': UA,
                'Referer': `${appConfig.site}/`,
            },
        })
        if (isCF(data)) {
            $utils.openSafari(url, UA)
            return jsonify({ list: [] })
        }
        cards = parseCards(data)
    } catch (e) {}

    return jsonify({ list: cards })
}
