"use strict";
// MyStreams — Nuvio Provider (pre-built, Hermes-compatible ES5)
// Source: movies2watch.biz
// Run `npm run build` to rebuild from src/mystreams/index.js

var BASE_URL = 'https://movies2watch.biz';

function fetchHtml(url) {
  return fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Referer': BASE_URL + '/',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    }
  }).then(function(r) { return r.text(); });
}

function extract(str, pattern) {
  var m = str.match(pattern);
  return m ? m[1] : null;
}

function findPageSlug(tmdbId, mediaType) {
  var searchUrl = BASE_URL + '/search/?keyword=' + tmdbId;
  return fetchHtml(searchUrl).then(function(html) {
    var type = mediaType === 'tv' ? 'series' : 'movie';
    var pattern = new RegExp('href="(' + BASE_URL.replace(/\./g, '\\.') + '\\/' + type + '\\/[^"]+)"', 'g');
    var urls = [];
    var m;
    while ((m = pattern.exec(html)) !== null) {
      if (urls.indexOf(m[1]) === -1) urls.push(m[1]);
    }
    if (urls.length === 0) return null;
    var candidates = urls.slice(0, 5);
    return Promise.all(
      candidates.map(function(url) {
        return fetchHtml(url).then(function(pageHtml) {
          if (pageHtml && pageHtml.length > 500) return { url: url, html: pageHtml };
          return null;
        }).catch(function() { return null; });
      })
    ).then(function(results) {
      for (var i = 0; i < results.length; i++) {
        if (results[i]) return results[i];
      }
      return null;
    });
  });
}

function extractEmbed(html) {
  var iframeSrc = extract(html, /iframe[^>]+src=["']([^"']+)["'][^>]*>/i);
  if (iframeSrc && iframeSrc.indexOf('http') === 0) return iframeSrc;
  var dataSrc = extract(html, /data-src=["']([^"']+)["']/i);
  if (dataSrc && dataSrc.indexOf('http') === 0) return dataSrc;
  var fileSrc = extract(html, /(?:file|src)\s*[:=]\s*["']([^"']+(?:m3u8|mp4)[^"']*)["']/i);
  if (fileSrc) return fileSrc;
  return null;
}

function resolveEmbed(embedUrl, referer) {
  if (!embedUrl) return Promise.resolve([]);
  if (embedUrl.match(/\.(m3u8|mp4)(\?|$)/i)) {
    return Promise.resolve([{
      name: 'MyStreams',
      title: 'Direct Stream',
      url: embedUrl,
      quality: 'HD'
    }]);
  }
  return fetch(embedUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'Referer': referer || BASE_URL + '/',
    }
  }).then(function(r) { return r.text(); })
  .then(function(html) {
    var streams = [];
    var m;
    var m3u8Pattern = /(https?:\/\/[^\s"'\\]+\.m3u8[^\s"'\\]*)/gi;
    while ((m = m3u8Pattern.exec(html)) !== null) {
      streams.push({ name: 'MyStreams', title: 'HLS', url: m[1].replace(/\\/g, ''), quality: 'HD' });
    }
    var mp4Pattern = /(https?:\/\/[^\s"'\\]+\.mp4[^\s"'\\]*)/gi;
    while ((m = mp4Pattern.exec(html)) !== null) {
      streams.push({ name: 'MyStreams', title: 'MP4', url: m[1].replace(/\\/g, ''), quality: 'HD' });
    }
    var filePattern = /"file"\s*:\s*"([^"]+)"/gi;
    while ((m = filePattern.exec(html)) !== null) {
      var url = m[1].replace(/\\/g, '');
      if (url.indexOf('http') === 0) {
        streams.push({ name: 'MyStreams', title: 'File', url: url, quality: 'HD' });
      }
    }
    return streams;
  })
  .catch(function(err) {
    console.error('[MyStreams] resolveEmbed error:', err.message);
    return [];
  });
}

function getEpisodeEmbed(html, pageUrl, season, episode) {
  var epPattern = new RegExp('href="([^"]+[?&](?:ep|episode)=' + episode + '[^"]*)"', 'i');
  var epLink = extract(html, epPattern);
  if (epLink) {
    return fetchHtml(epLink).then(function(epHtml) {
      return extractEmbed(epHtml);
    });
  }
  return Promise.resolve(extractEmbed(html));
}

function getStreams(tmdbId, mediaType, season, episode) {
  console.log('[MyStreams] Fetching', mediaType, tmdbId, season ? 'S' + season + 'E' + episode : '');
  return findPageSlug(tmdbId, mediaType)
    .then(function(result) {
      if (!result) {
        console.warn('[MyStreams] No page found for', tmdbId);
        return [];
      }
      var pageHtml = result.html;
      var pageUrl = result.url;
      if (mediaType === 'tv' && season && episode) {
        return Promise.resolve(getEpisodeEmbed(pageHtml, pageUrl, season, episode))
          .then(function(embedUrl) {
            return resolveEmbed(embedUrl, pageUrl);
          });
      } else {
        var embedUrl = extractEmbed(pageHtml);
        return resolveEmbed(embedUrl, pageUrl);
      }
    })
    .catch(function(err) {
      console.error('[MyStreams] Error:', err.message);
      return [];
    });
}

module.exports = { getStreams: getStreams };
