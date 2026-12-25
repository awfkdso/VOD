const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/604.1.14 (KHTML, like Gecko)'
const cheerio = createCheerio()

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
        { name: 'AI影视', ui: 1, ext: { id: 'aigcyingshi' } },
        { name: '今日热播', ui: 1, ext: { id: 'dayhot.php', single: true } },
        { name: '连载更新', ui: 1, ext: { id: 'daynew.php', single: true } },
    ],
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

// 1. 获取分类列表
async function getCards(ext) {
    ext = argsify(ext)
    let { page = 1, id = 'Movie', single = false } = ext

    if (single && page > 1) {
        return jsonify({ list: [] })
    }

    let url = ''
    if (single) {
        url = `${appConfig.site}/${id}`
    } else {
        url = page == 1
            ? `${appConfig.site}/${id}/index.html`
            : `${appConfig.site}/${id}/index${page}.html`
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

    return jsonify({ list: cards })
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

        // Auete 常见选集容器：#player_list > div 或 .player_list
        $('#player_list > div, .player_list').each((idx, block) => {
            const $block = $(block)
            const title = $block.find('h2, .title, .card-header').first().text().trim() || `线路${idx + 1}`
            let tracks = []

            $block.find('ul li a, a.btn').each((_, a) => {
                const $a = $(a)
                const href = $a.attr('href')
                const name = $a.text().trim()
                if (href && name && !href.startsWith('javascript')) {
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

        // 兜底：如果容器类名变动，直接匹配包含播放路径的链接
        if (groups.length === 0) {
            let tracks = []
            $('a[href*="v-"], a[href*="/play/"]').each((_, a) => {
                const $a = $(a)
                const href = $a.attr('href')
                const name = $a.text().trim()
                if (href && name) {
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

        // 方式 1：Auete 常见的 base64 编码变量 var now = base64decode("...")
        const b64Match = data.match(/now\s*=\s*base64decode\(["']([^"']+)["']\)/i)
        if (b64Match && b64Match[1] && typeof atob === 'function') {
            try {
                videoUrl = atob(b64Match[1])
            } catch (e) {}
        }

        // 方式 2：海洋 CMS 标准变量 var now="https://....m3u8"
        if (!videoUrl) {
            const nowMatch = data.match(/var\s+now\s*=\s*["']([^"']+)["']/)
            if (nowMatch && nowMatch[1] && nowMatch[1].startsWith('http')) {
                videoUrl = nowMatch[1]
            }
        }

        // 方式 3：直接匹配页面里的 m3u8 / mp4 直链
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
                        'Referer': `${appConfig.site}/`,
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

        // 搜索页如果改用了 list-group/media 布局，做一次兼容提取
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
