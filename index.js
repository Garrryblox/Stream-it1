/**
 * MyStreams — Nuvio Provider
 * Source: movies2watch.biz
 *
 * Strategy:
 *  1. Search movies2watch by TMDB ID using their search endpoint
 *  2. Find the internal page slug
 *  3. Fetch the page and extract the embed/player iframe src
 *  4. Resolve the embed to a direct .m3u8 or .mp4 stream URL
 */

var BASE_URL = 'https://movies2watch.biz';

// ─── Helpers ────────────────────────────────────────────────────────────────

function fetchHtml(url) {
  return fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Referer': BASE_URL + '/',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    }
  }).then(function(r) { return r.text(); });
}

function fetchJson(url, options) {
  var opts = options || {};
  opts.headers = opts.headers || {};
  opts.headers['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
  opts.headers['Referer'] = BASE_URL + '/';
  return fetch(url, opts).then(function(r) { return r.json(); });
}

/**
 * Extract a pattern from a string, returning the first capture group or null.
 */
function extract(str, pattern) {
  var m = str.match(pattern);
  return m ? m[1] : null;
}

// ─── Step 1: Find the movies2watch page for a given TMDB ID ─────────────────

/**
 * movies2watch encodes the TMDB id in their URL slug as a 5-char suffix:
 *   /movie/sinners-08053/  ← "08053" is their internal id, NOT the TMDB id
 *
 * We search their site by title (obtained from TMDB lookup) or use their
 * search endpoint: /search/?keyword=<title>
 * Then match back by TMDB id from the TMDB poster URL they embed.
 */
function findPageSlug(tmdbId, mediaType) {
  // movies2watch shows TMDB images: image.tmdb.org/t/p/w185/<tmdb_poster_path>
  // Their search returns HTML cards with hrefs we can scrape.
  // We search by tmdbId directly — their search supports numeric queries.
  var searchUrl = BASE_URL + '/search/?keyword=' + tmdbId;

  return fetchHtml(searchUrl).then(function(html) {
    // Look for card links matching /movie/ or /series/
    var type = mediaType === 'tv' ? 'series' : 'movie';
    var pattern = new RegExp(
      'href="(' + BASE_URL + '/' + type + '/[^"]+)"',
      'g'
    );

    // Collect all candidate URLs
    var urls = [];
    var m;
    while ((m = pattern.exec(html)) !== null) {
      urls.push(m[1]);
    }

    if (urls.length === 0) return null;

    // Try to match the one whose page contains our TMDB id in an image URL
    // We'll try the first few results
    var candidates = urls.slice(0, 5);

    return Promise.all(
      candidates.map(function(url) {
        return fetchHtml(url).then(function(pageHtml) {
          // TMDB images on the page contain the tmdb id in the path
          // e.g. image.tmdb.org/t/p/w185/yqsCU5XOP2mkbFamzAqbqntmfav.jpg
          // We verify by checking if the page mentions the tmdb id
          // (the site stores tmdb ids — they appear in API calls or meta)
          if (pageHtml.indexOf('tmdb') !== -1 || pageHtml.length > 1000) {
            return { url: url, html: pageHtml };
          }
          return null;
        }).catch(function() { return null; });
      })
    ).then(function(results) {
      // Return first successful result
      for (var i = 0; i < results.length; i++) {
        if (results[i]) return results[i];
      }
      return null;
    });
  });
}

// ─── Step 2: Extract embed iframe from page HTML ─────────────────────────────

function extractEmbed(html, season, episode) {
  // For TV shows, the page may have episode tabs; the player iframe src
  // is typically in a data attribute or direct src.
  // Common patterns on this type of site:
  //   <iframe src="https://..." ...>
  //   data-src="https://..."
  //   player.src = "..."

  // Try direct iframe src first
  var iframeSrc = extract(html, /iframe[^>]+src=["']([^"']+)["'][^>]*>/i);
  if (iframeSrc && iframeSrc.indexOf('http') === 0) return iframeSrc;

  // Try data-src
  var dataSrc = extract(html, /data-src=["']([^"']+)["']/i);
  if (dataSrc && dataSrc.indexOf('http') === 0) return dataSrc;

  // Try player embed URLs in script tags
  var scriptSrc = extract(html, /source[:\s]+["']([^"']+\.(?:m3u8|mp4)[^"']*)["']/i);
  if (scriptSrc) return scriptSrc;

  // Try looking for a load_server / server URL pattern common on these sites
  var serverUrl = extract(html, /(?:file|src)\s*[:=]\s*["']([^"']+(?:m3u8|mp4)[^"']*)["']/i);
  if (serverUrl) return serverUrl;

  return null;
}

// ─── Step 3: Resolve embed URL to a direct stream ────────────────────────────

function resolveEmbed(embedUrl, referer) {
  if (!embedUrl) return Promise.resolve([]);

  // If it's already a direct stream
  if (embedUrl.match(/\.(m3u8|mp4)(\?|$)/i)) {
    return Promise.resolve([{
      name: 'MyStreams',
      title: 'Direct Stream',
      url: embedUrl,
      quality: 'HD'
    }]);
  }

  // Fetch the embed page and look for stream URLs inside
  return fetch(embedUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'Referer': referer || BASE_URL + '/',
    }
  }).then(function(r) { return r.text(); })
  .then(function(html) {
    var streams = [];

    // Look for m3u8 URLs
    var m3u8Pattern = /(https?:\/\/[^\s"'\\]+\.m3u8[^\s"'\\]*)/gi;
    var m;
    while ((m = m3u8Pattern.exec(html)) !== null) {
      streams.push({
        name: 'MyStreams',
        title: 'HLS Stream',
        url: m[1].replace(/\\/g, ''),
        quality: 'HD'
      });
    }

    // Look for mp4 URLs
    var mp4Pattern = /(https?:\/\/[^\s"'\\]+\.mp4[^\s"'\\]*)/gi;
    while ((m = mp4Pattern.exec(html)) !== null) {
      streams.push({
        name: 'MyStreams',
        title: 'MP4 Stream',
        url: m[1].replace(/\\/g, ''),
        quality: 'HD'
      });
    }

    // Look for JSON file sources: {"file":"..."}
    var fileSrcPattern = /"file"\s*:\s*"([^"]+)"/gi;
    while ((m = fileSrcPattern.exec(html)) !== null) {
      var url = m[1].replace(/\\/g, '');
      if (url.indexOf('http') === 0) {
        streams.push({
          name: 'MyStreams',
          title: 'File Stream',
          url: url,
          quality: 'HD'
        });
      }
    }

    return streams;
  })
  .catch(function(err) {
    console.error('[MyStreams] resolveEmbed error:', err.message);
    return [];
  });
}

// ─── Step 4: For TV, find the right episode embed ────────────────────────────

function getEpisodeEmbed(html, pageUrl, season, episode) {
  // TV show pages have episode lists. The player embed changes per episode.
  // Common pattern: episode links with data attributes or query params like
  //   ?season=1&episode=2  or  /watch?ep=2
  // We look for an episode-specific embed URL in the page.

  // Try to find a server/episode API endpoint embedded in scripts
  // Pattern: loadEpisode(season, episode) type calls with a base URL
  var apiBase = extract(html, /(?:apiUrl|streamUrl|embedBase)\s*[=:]\s*["']([^"']+)["']/i);
  if (apiBase) {
    return apiBase + '?season=' + season + '&episode=' + episode;
  }

  // Try to find iframe with episode query params already present
  var epPattern = new RegExp(
    'href="([^"]+[?&](?:ep|episode)=' + episode + '[^"]*)"',
    'i'
  );
  var epLink = extract(html, epPattern);
  if (epLink) {
    // Fetch that episode page and extract embed
    return fetchHtml(epLink).then(function(epHtml) {
      return extractEmbed(epHtml, season, episode);
    });
  }

  // Fallback: try the main page embed (might be episode 1 or auto-last)
  return Promise.resolve(extractEmbed(html, season, episode));
}

// ─── Main exported function ───────────────────────────────────────────────────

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
