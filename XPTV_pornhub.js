const cheerio = createCheerio()

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

const BASE_HEADERS = {
    'User-Agent': UA,
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    'Cookie': 'accessAgeDisclaimerPH=1; platform=pc',
}

let appConfig = {
    ver: 1,
    title: 'pornhub',
    site: 'https://cn.pornhub.com',
    tabs: [
        // 基础排序
        { name: '首页', ext: { path: '/video' }, ui: 1 },
        { name: '最热门', ext: { path: '/video?o=ht' }, ui: 1 },
        { name: '最新', ext: { path: '/video?o=cm' }, ui: 1 },
        { name: '最多观看', ext: { path: '/video?o=mv' }, ui: 1 },
        { name: '最高评分', ext: { path: '/video?o=tr' }, ui: 1 },
        { name: '最长视频', ext: { path: '/video?o=lg' }, ui: 1 },
        { name: '高清', ext: { path: '/video?hd=1' }, ui: 1 },
        // 热门专区与分类
        { name: '中文', ext: { path: '/video/search?search=%E4%B8%AD%E6%96%87' }, ui: 1 },
        { name: '国产', ext: { path: '/video/search?search=%E5%9B%BD%E4%BA%A7' }, ui: 1 },
        { name: '日本', ext: { path: '/video?c=111' }, ui: 1 },
        { name: '亚洲', ext: { path: '/video?c=1' }, ui: 1 },
        { name: '业余', ext: { path: '/video?c=15' }, ui: 1 },
        { name: '自拍', ext: { path: '/video?c=131' }, ui: 1 },
        { name: '认证达人', ext: { path: '/video?c=141' }, ui: 1 },
        { name: '第一视角', ext: { path: '/video?c=41' }, ui: 1 },
        { name: '熟女', ext: { path: '/video?c=29' }, ui: 1 },
        { name: '动漫', ext: { path: '/video?c=36' }, ui: 1 },
    ],
}

async function getConfig() {
    return jsonify(appConfig)
}

function parseCards(html) {
    const $ = cheerio.load(html)
    let cards = []

    $('li.pcVideoListItem, li.videoBox').each((_, element) => {
        const $el = $(element)
        const $a = $el.find('.phimage a, a.linkVideoThumb').first()
        const href = $a.attr('href')

        // 过滤掉广告或无效卡片
        if (!href || !href.includes('view_video.php')) return

        const title = ($el.find('.title a').attr('title') || $el.find('.title a').text() || $a.attr('title') || '').trim()
        const $img = $el.find('img').first()
        const cover =
            $img.attr('data-thumb_url') ||
            $img.attr('data-mediumthumb') ||
            $img.attr('data-src') ||
            $img.attr('src') ||
            ''

        const subTitle = $el.find('.views').text().trim() || ''
        const duration = $el.find('.duration').text().trim() || ''
        const fullUrl = href.startsWith('http') ? href : appConfig.site + href

        cards.push({
            vod_id: href,
            vod_name: title,
            vod_pic: cover,
            vod_remarks: subTitle,
            vod_duration: duration,
            ext: {
                url: fullUrl,
            },
        })
    })

    return cards
}

async function getCards(ext) {
    ext = argsify(ext)
    let { page = 1, path = '/video' } = ext
    let url = appConfig.site + path

    if (page > 1) {
        url += (url.includes('?') ? '&' : '?') + `page=${page}`
    }

    const { data } = await $fetch.get(url, {
        headers: BASE_HEADERS,
    })

    return jsonify({
        list: parseCards(data),
    })
}

async function getTracks(ext) {
    ext = argsify(ext)
    let tracks = []
    let url = ext.url

    const { data } = await $fetch.get(url, {
        headers: {
            ...BASE_HEADERS,
            Referer: `${appConfig.site}/`,
        },
    })

    const match = data.match(/var\s+flashvars_\d+\s*=\s*(\{[\s\S]*?\});/)
    if (match && match[1]) {
        try {
            const json = JSON.parse(match[1])
            const mediaList = json.mediaDefinitions || []
            const videos = mediaList.filter((e) => e.format === 'hls' && e.videoUrl)

            videos.forEach((e) => {
                const qualityName = Array.isArray(e.quality)
                    ? '自动(HLS)'
                    : `${e.quality}P`

                tracks.push({
                    name: qualityName,
                    pan: '',
                    ext: {
                        url: e.videoUrl,
                    },
                })
            })
        } catch (err) {
            // JSON 解析失败时返回空列表避免脚本崩溃
        }
    }

    return jsonify({
        list: [
            {
                title: '默认分组',
                tracks,
            },
        ],
    })
}

async function getPlayinfo(ext) {
    ext = argsify(ext)
    const url = ext.url
    const headers = {
        'User-Agent': UA,
        'Referer': `${appConfig.site}/`,
    }

    return jsonify({ urls: [url], headers: [headers] })
}

async function search(ext) {
    ext = argsify(ext)
    let text = encodeURIComponent(ext.text)
    let page = ext.page || 1
    let url = `${appConfig.site}/video/search?search=${text}&page=${page}`

    const { data } = await $fetch.get(url, {
        headers: BASE_HEADERS,
    })

    return jsonify({
        list: parseCards(data),
    })
}
