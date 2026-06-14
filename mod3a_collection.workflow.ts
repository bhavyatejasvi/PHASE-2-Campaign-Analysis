import { workflow, node, trigger, splitInBatches, nextBatch, ifElse, expr, newCredential, sticky } from '@n8n/workflow-sdk';

// ─────────────────────────────────────────────────────────────────────────────
// GLOBAL — Config (documentary, manual-trigger chain)
// ─────────────────────────────────────────────────────────────────────────────
const cfgTrigger = trigger({
  type: 'n8n-nodes-base.manualTrigger',
  version: 1,
  config: { name: '[GLOBAL] Manual — config preview', position: [-400, 1200] },
  output: [{}]
});

const configNode = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: '[GLOBAL] Config — MOD3 Instagram campaign settings',
    position: [-160, 1200],
    parameters: {
      mode: 'runOnceForAllItems',
      jsCode: [
        "const config = {",
        "  postgres_schema: 'pipeline',",
        "  slack_channel: $env.SLACK_CHANNEL_DISCOVERY || '#brand-discovery',",
        "  slack_alerts: $env.SLACK_CHANNEL_ALERTS || '#pipeline-alerts',",
        "  google_sheets_id: $env.MOD3_GOOGLE_SHEETS_ID,",
        "  lookback_days: 365, max_posts_per_brand: 500, max_hashtag_posts: 200,",
        "  max_influencers: 50, campaign_cluster_days: 21, min_posts_for_campaign: 3, batch_size: 10",
        "};",
        "return [{ json: config }];"
      ].join('\n')
    }
  },
  output: [{ postgres_schema: 'pipeline' }]
});

// ─────────────────────────────────────────────────────────────────────────────
// GLOBAL — Error Handler (format → slack alert → postgres log)
// ─────────────────────────────────────────────────────────────────────────────
const errFormat = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: '[GLOBAL] Error Handler — format error',
    position: [2400, 1600],
    parameters: {
      mode: 'runOnceForAllItems',
      jsCode: [
        "const item = $input.first() || { json: {} };",
        "const j = item.json || {};",
        "return [{ json: {",
        "  node_name: j.node_name || ($node && $node.name) || 'Unknown',",
        "  module: 'mod3', unit: j.unit || 'unknown', brand_id: j.brand_id || null,",
        "  error_message: (j.message || j.description || JSON.stringify(j)).toString().substring(0,400),",
        "  timestamp: new Date().toISOString()",
        "} }];"
      ].join('\n')
    }
  },
  output: [{ node_name: 'X', error_message: 'err', timestamp: 't' }]
});

const errSlack = node({
  type: 'n8n-nodes-base.slack',
  version: 2.5,
  config: {
    name: '[GLOBAL] Error Handler — Slack alert',
    position: [2640, 1600],
    parameters: {
      resource: 'message', operation: 'post', select: 'channel',
      channelId: { __rl: true, mode: 'name', value: '#pipeline-alerts' },
      messageType: 'text',
      text: expr('🚨 *MOD-3 Error* | {{ $json.node_name }} | {{ $json.error_message }} | {{ $json.timestamp }}'),
      otherOptions: {}
    },
    credentials: { slackApi: newCredential('Slack') }
  },
  output: [{ ok: true }]
});

const errPg = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: '[GLOBAL] Error Handler — Postgres log',
    position: [2880, 1600],
    parameters: {
      operation: 'executeQuery',
      query: "INSERT INTO pipeline.pipeline_events (module, unit, event_type, event_data) VALUES ('mod3', $1, 'error', $2::jsonb)",
      options: { queryReplacement: expr('={{ $json.unit }},{{ JSON.stringify($json) }}') }
    },
    credentials: { postgres: newCredential('Postgres account 2') }
  },
  output: [{ ok: true }]
});

// ═════════════════════════════════════════════════════════════════════════════
// UNIT 3-ORCHESTRATOR
// ═════════════════════════════════════════════════════════════════════════════
const orchTrigger = trigger({
  type: 'n8n-nodes-base.scheduleTrigger',
  version: 1.3,
  config: {
    name: '[MOD-3O] Trigger — daily orchestrator',
    position: [-400, 0],
    parameters: { rule: { interval: [{ field: 'cronExpression', expression: '0 0 1 * * *' }] } }
  },
  output: [{}]
});

const orchSelect = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: '[MOD-3O] Postgres — SELECT brands ready for mod3',
    position: [-160, 0],
    onError: 'continueErrorOutput',
    parameters: {
      operation: 'executeQuery',
      query: "SELECT brand_id, canonical_name, ig_handle, ig_followers, category, priority_tier, pipeline_status FROM pipeline.brands WHERE pipeline_status->>'mod2_complete' = 'true' AND (pipeline_status->>'mod3_started' = 'false' OR pipeline_status->>'mod3_started' IS NULL) AND ig_handle IS NOT NULL AND priority_tier IN ('P1','P2','P3') ORDER BY CASE priority_tier WHEN 'P1' THEN 1 WHEN 'P2' THEN 2 ELSE 3 END, amount_crore DESC NULLS LAST LIMIT 30",
      options: {}
    },
    credentials: { postgres: newCredential('Postgres account 2') }
  },
  output: [{ brand_id: 'uuid', canonical_name: 'Brand', ig_handle: 'brand', ig_followers: 1000 }]
});

const orchGuard = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: '[MOD-3O] Code — zero brands guard',
    position: [80, 0],
    parameters: {
      mode: 'runOnceForAllItems',
      jsCode: [
        "const items = $input.all();",
        "if (!items || items.length === 0) {",
        "  return [{ json: { _skip: true, reason: 'no brands ready', ts: new Date().toISOString() } }];",
        "}",
        "return items;"
      ].join('\n')
    }
  },
  output: [{ brand_id: 'uuid' }]
});

const orchSkipCheck = ifElse({
  version: 2.3,
  config: {
    name: '[MOD-3O] IF — skip?',
    position: [300, 0],
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
        conditions: [{ leftValue: expr('{{ $json._skip }}'), rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }],
        combinator: 'and'
      }
    }
  }
});

const orchSkipSlack = node({
  type: 'n8n-nodes-base.slack',
  version: 2.5,
  config: {
    name: '[MOD-3O] Slack — no brands ready',
    position: [540, -160],
    parameters: {
      resource: 'message', operation: 'post', select: 'channel',
      channelId: { __rl: true, mode: 'name', value: '#brand-discovery' },
      messageType: 'text',
      text: expr('ℹ️ MOD-3 Orchestrator — no brands ready, skipping ({{ $json.ts }})'),
      otherOptions: {}
    },
    credentials: { slackApi: newCredential('Slack') }
  },
  output: [{ ok: true }]
});

const orchBatch = splitInBatches({
  version: 3,
  config: { name: '[MOD-3O] Split In Batches — 10 brands', position: [540, 160], parameters: { batchSize: 10 } }
});

const orchMarkStarted = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: '[MOD-3O] Postgres — mark mod3_started = true',
    position: [780, 320],
    onError: 'continueErrorOutput',
    parameters: {
      operation: 'executeQuery',
      query: "UPDATE pipeline.brands SET pipeline_status = pipeline_status || ('{\"mod3_started\":true,\"mod3_started_at\":\"' || now()::text || '\"}')::jsonb, updated_at = now() WHERE brand_id = $1::uuid",
      options: { queryReplacement: expr('={{ $json.brand_id }}') }
    },
    credentials: { postgres: newCredential('Postgres account 2') }
  },
  output: [{ brand_id: 'uuid' }]
});

const orchPostCollect = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.4,
  config: {
    name: '[MOD-3O] HTTP — POST to Unit 3A webhook',
    position: [1020, 320],
    onError: 'continueErrorOutput',
    parameters: {
      method: 'POST',
      url: expr("{{ ($env.PIPELINE_WEBHOOK_BASE_URL || 'http://localhost:5678') + '/webhook/api/mod3/collect-ig-posts' }}"),
      sendBody: true, contentType: 'json', specifyBody: 'json',
      jsonBody: expr('{{ JSON.stringify({ brand_id: $json.brand_id, canonical_name: $json.canonical_name, ig_handle: $json.ig_handle, ig_followers: $json.ig_followers, category: $json.category, priority_tier: $json.priority_tier }) }}'),
      options: { timeout: 30000 }
    }
  },
  output: [{ ok: true }]
});

const orchLogDispatch = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: '[MOD-3O] Postgres — log orchestration_dispatched',
    position: [1260, 320],
    onError: 'continueErrorOutput',
    parameters: {
      operation: 'executeQuery',
      query: "INSERT INTO pipeline.pipeline_events (module, unit, event_type, event_data) VALUES ('mod3','3-orchestrator','orchestration_dispatched', $1::jsonb)",
      options: { queryReplacement: expr('={{ JSON.stringify({ brand_id: $json.brand_id, ts: $now.toISO() }) }}') }
    },
    credentials: { postgres: newCredential('Postgres account 2') }
  },
  output: [{ ok: true }]
});

const orchSummary = node({
  type: 'n8n-nodes-base.slack',
  version: 2.5,
  config: {
    name: '[MOD-3O] Slack — daily run summary',
    position: [780, 0],
    executeOnce: true,
    parameters: {
      resource: 'message', operation: 'post', select: 'channel',
      channelId: { __rl: true, mode: 'name', value: '#brand-discovery' },
      messageType: 'text',
      text: expr('🗓️ *MOD-3 Orchestrator* dispatched {{ $runIndex }} batch(es) of brands for Instagram campaign collection.'),
      otherOptions: {}
    },
    credentials: { slackApi: newCredential('Slack') }
  },
  output: [{ ok: true }]
});

// ═════════════════════════════════════════════════════════════════════════════
// UNIT 3A — Brand Instagram Posts (1 year)
// ═════════════════════════════════════════════════════════════════════════════
const aWebhook = trigger({
  type: 'n8n-nodes-base.webhook',
  version: 2.1,
  config: {
    name: '[MOD-3A] Webhook — brand posts collection',
    position: [-400, 400],
    parameters: { httpMethod: 'POST', path: 'api/mod3/collect-ig-posts', responseMode: 'responseNode', options: {} }
  },
  output: [{ body: { brand_id: 'uuid', ig_handle: 'brand', ig_followers: 1000 } }]
});

const aNormalize = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: '[MOD-3A] Code — normalize webhook input',
    position: [-160, 400],
    parameters: {
      mode: 'runOnceForAllItems',
      jsCode: [
        "const b = $input.first().json;",
        "const p = b.body || b;",
        "return [{ json: { brand_id: p.brand_id, canonical_name: p.canonical_name, ig_handle: p.ig_handle, ig_followers: Number(p.ig_followers)||0, category: p.category, priority_tier: p.priority_tier } }];"
      ].join('\n')
    }
  },
  output: [{ brand_id: 'uuid', ig_handle: 'brand', ig_followers: 1000 }]
});

const aProfile = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.4,
  config: {
    name: '[MOD-3A] Apify — Instagram profile scraper',
    position: [80, 400],
    onError: 'continueErrorOutput',
    parameters: {
      method: 'POST',
      url: expr("{{ ($env.APIFY_API_BASE || 'https://api.apify.com/v2') + '/acts/' + ($env.APIFY_ACTOR_IG_PROFILE || 'apify~instagram-profile-scraper') + '/run-sync-get-dataset-items?token=' + $env.APIFY_API_KEY + '&timeout=60' }}"),
      sendBody: true, contentType: 'json', specifyBody: 'json',
      jsonBody: expr('{{ JSON.stringify({ usernames: [$json.ig_handle] }) }}'),
      options: { timeout: 90000 }
    }
  },
  output: [{ followersCount: 1000, followsCount: 100, postsCount: 50 }]
});

const aPosts = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.4,
  config: {
    name: '[MOD-3A] Apify — Instagram posts scraper (1y)',
    position: [300, 400],
    onError: 'continueErrorOutput',
    executeOnce: true,
    parameters: {
      method: 'POST',
      url: expr("{{ ($env.APIFY_API_BASE || 'https://api.apify.com/v2') + '/acts/' + ($env.APIFY_ACTOR_IG_POSTS || 'apify~instagram-scraper') + '/run-sync-get-dataset-items?token=' + $env.APIFY_API_KEY + '&timeout=180' }}"),
      sendBody: true, contentType: 'json', specifyBody: 'json',
      jsonBody: expr("{{ JSON.stringify({ directUrls: ['https://www.instagram.com/' + $('[MOD-3A] Code — normalize webhook input').item.json.ig_handle + '/'], resultsType: 'posts', resultsLimit: 500, addParentData: false, scrapePostsUntilDate: $now.minus({ days: 365 }).toFormat('yyyy-MM-dd') }) }}"),
      options: { timeout: 240000 }
    }
  },
  output: [{ timestamp: '2025-01-01T00:00:00Z', caption: '#newdrop', likesCount: 100, commentsCount: 5 }]
});

const aEnrich = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: '[MOD-3A] Code — filter 365d + enrich (hashtags, type, offer, ER)',
    position: [520, 400],
    parameters: {
      mode: 'runOnceForAllItems',
      jsCode: [
        "const meta = $('[MOD-3A] Code — normalize webhook input').first().json;",
        "const raw = $input.all().map(i => i.json);",
        "const posts = raw.length === 1 && Array.isArray(raw[0]) ? raw[0] : raw;",
        "const cutoff = new Date(Date.now() - 365*24*60*60*1000);",
        "const typeMap = {",
        "  product_launch:['introducing','new launch','meet our','now available','launching','arrived','new drop'],",
        "  discount:['off','sale','flat','discount','deal','cashback','upto','save'],",
        "  ugc_repost:['repost','regram','as seen on','community loves','your story'],",
        "  founder_content:['our story','why we','i started','journey','behind the scenes','bts'],",
        "  tutorial:['how to','tutorial','steps','guide','routine','diy','try this'],",
        "  testimonial:['review','feedback','loved by','customer story','results','transformation'],",
        "  festive:['diwali','holi','celebrate','festive','occasion','festival'],",
        "  collab:['collab','collaboration','together with','partnered with','x '], awareness:[] };",
        "const seasonals=['diwali','holi','valentine','christmas','eid','navratri','independence day','raksha bandhan','new year','great indian sale'];",
        "const purchaseKws=['where to buy','link in bio','how to order','how much','price','just ordered','bought this','getting this'];",
        "const out = [];",
        "(posts||[]).forEach(p => {",
        "  if (!p || typeof p !== 'object') return;",
        "  const d = new Date(p.timestamp || (p.takenAtTimestamp*1000) || (p.taken_at_timestamp*1000));",
        "  if (!(d >= cutoff)) return;",
        "  const caption = p.caption || p.caption_text || '';",
        "  const text = caption.toLowerCase();",
        "  const hashtags = [...new Set([...(p.hashtags||[]), ...[...caption.matchAll(/#([a-zA-Z0-9_]+)/g)].map(m=>'#'+m[1].toLowerCase())])];",
        "  const tagged = [...new Set([...(p.taggedUsers||p.mentions||[]).map(x=>(x.username||x).toString().toLowerCase()), ...[...caption.matchAll(/@([a-zA-Z0-9._]+)/g)].map(m=>m[1].toLowerCase())])].filter(h=>h!==(meta.ig_handle||'').toLowerCase());",
        "  let content_type='awareness', maxScore=0;",
        "  Object.entries(typeMap).forEach(([t,kws])=>{ const s=kws.filter(k=>text.includes(k)).length; if(s>maxScore){maxScore=s;content_type=t;} });",
        "  const seasonal_tag = seasonals.find(s=>text.includes(s)) || null;",
        "  const pctMatch = text.match(/(\\d{1,2})\\s*%\\s*off/i) || text.match(/flat\\s+(\\d{1,2})\\s*%/i) || text.match(/upto?\\s+(\\d{1,2})/i);",
        "  const discount_pct = pctMatch ? parseInt(pctMatch[1]) : null;",
        "  const has_offer = discount_pct !== null || ['off','sale','flat','cashback','bogo','bundle','free shipping'].some(k=>text.includes(k));",
        "  const offer_type = /bogo|buy.+get/i.test(text)?'bogo': /bundle|combo|kit/i.test(text)?'bundle': /free\\s*ship/i.test(text)?'free_shipping': discount_pct?'discount_pct': has_offer?'generic_offer':null;",
        "  const likes = p.likesCount||p.likes_count||p.likes||0;",
        "  const comments = p.commentsCount||p.comments_count||p.comments||0;",
        "  const followers = meta.ig_followers || 1;",
        "  const er = parseFloat(((likes+comments)/followers*100).toFixed(4));",
        "  const views = p.videoViewCount||p.video_view_count||p.videoPlayCount||null;",
        "  const post_type = (p.type==='Video'||p.mediaType==='VIDEO'||views>0)?'reel': ((p.childPosts||p.sidecarItems||[]).length>0)?'carousel':'image';",
        "  const posted_at = p.timestamp ? new Date(p.timestamp).toISOString() : p.takenAtTimestamp ? new Date(p.takenAtTimestamp*1000).toISOString() : null;",
        "  const allComments = (p.latestComments||p.comments_data||[]).map(c=>(c.text||c.body||'').toLowerCase());",
        "  const purchase_intent_count = allComments.filter(c=>purchaseKws.some(k=>c.includes(k))).length;",
        "  const shortcode = p.shortCode||p.id||'';",
        "  out.push({ json: { brand_id: meta.brand_id, canonical_name: meta.canonical_name, ig_handle: meta.ig_handle, ig_followers: followers, poster_type:'brand', caption, hashtags, tagged_accounts: tagged, content_type, seasonal_tag, has_offer, offer_type, discount_pct, likes, comments, views, post_type, posted_at, er, purchase_intent_count, shortcode, post_url: p.url || ('https://www.instagram.com/p/'+shortcode) } });",
        "});",
        "if (!out.length) return [{ json: { _no_posts: true, brand_id: meta.brand_id, canonical_name: meta.canonical_name, ig_handle: meta.ig_handle } }];",
        "const ers = out.map(o=>o.json.er).filter(e=>e>0 && e<100);",
        "const avgEr = ers.length ? parseFloat((ers.reduce((a,b)=>a+b,0)/ers.length).toFixed(4)) : 0;",
        "out.forEach(o=>o.json.brand_baseline_er = avgEr);",
        "return out;"
      ].join('\n')
    }
  },
  output: [{ brand_id: 'uuid', post_url: 'https://...', er: 1.5, brand_baseline_er: 1.2 }]
});

const aHasPosts = ifElse({
  version: 2.3,
  config: {
    name: '[MOD-3A] IF — posts found?',
    position: [740, 400],
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
        conditions: [{ leftValue: expr('{{ $json._no_posts }}'), rightValue: true, operator: { type: 'boolean', operation: 'notTrue', singleValue: true } }],
        combinator: 'and'
      }
    }
  }
});

const aBuildInsert = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: '[MOD-3A] Code — build ig_posts INSERT SQL',
    position: [960, 320],
    parameters: {
      mode: 'runOnceForAllItems',
      jsCode: [
        "const rows = $input.all().map(i=>i.json);",
        "const q = v => v===null||v===undefined ? 'NULL' : \"'\" + String(v).replace(/'/g,\"''\") + \"'\";",
        "const arr = a => !a||!a.length ? \"'{}'::text[]\" : 'ARRAY[' + a.map(q).join(',') + ']::text[]';",
        "const n = v => v===null||v===undefined||v===''?'NULL':Number(v);",
        "const b = v => v?'true':'false';",
        "const vals = rows.map(r => `(${q(r.brand_id)}::uuid,'brand',${q(r.ig_handle)},${n(r.ig_followers)},${q(r.post_url)},${q(r.shortcode)},${q(r.post_type)},${r.posted_at?q(r.posted_at)+'::timestamptz':'NULL'},${q(r.caption)},${arr(r.hashtags)},${arr(r.tagged_accounts)},${n(r.likes)},${n(r.comments)},${r.views==null?'NULL':n(r.views)},${n(r.er)},${q(r.content_type)},${q(r.seasonal_tag)},${b(r.has_offer)},${q(r.offer_type)},${r.discount_pct==null?'NULL':n(r.discount_pct)},${n(r.purchase_intent_count)},false)`).join(',');",
        "const sql = `INSERT INTO pipeline.ig_posts (brand_id,poster_type,poster_handle,poster_followers,post_url,post_shortcode,post_type,posted_at,caption,hashtags,tagged_accounts,likes,comments,views,engagement_rate,content_type,seasonal_tag,has_offer,offer_type,discount_pct,purchase_intent_count,is_campaign_post) VALUES ${vals} ON CONFLICT (post_url) DO UPDATE SET likes=EXCLUDED.likes, comments=EXCLUDED.comments, engagement_rate=EXCLUDED.engagement_rate, purchase_intent_count=EXCLUDED.purchase_intent_count;`;",
        "return [{ json: { sql, brand_id: rows[0].brand_id, canonical_name: rows[0].canonical_name, ig_handle: rows[0].ig_handle, post_count: rows.length } }];"
      ].join('\n')
    }
  },
  output: [{ sql: 'INSERT ...', brand_id: 'uuid', post_count: 10 }]
});

const aInsert = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: '[MOD-3A] Postgres — INSERT ig_posts (brand batch)',
    position: [1180, 320],
    onError: 'continueErrorOutput',
    parameters: { operation: 'executeQuery', query: expr('{{ $json.sql }}'), options: {} },
    credentials: { postgres: newCredential('Postgres account 2') }
  },
  output: [{ ok: true }]
});

const aLog = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: '[MOD-3A] Postgres — log ig_posts_collected',
    position: [1400, 320],
    onError: 'continueErrorOutput',
    parameters: {
      operation: 'executeQuery',
      query: "INSERT INTO pipeline.pipeline_events (module, unit, event_type, event_data) VALUES ('mod3','3a','ig_posts_collected', $1::jsonb)",
      options: { queryReplacement: expr('={{ JSON.stringify({ brand_id: $(\'[MOD-3A] Code — build ig_posts INSERT SQL\').item.json.brand_id, post_count: $(\'[MOD-3A] Code — build ig_posts INSERT SQL\').item.json.post_count }) }}') }
    },
    credentials: { postgres: newCredential('Postgres account 2') }
  },
  output: [{ ok: true }]
});

const aPostNext = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.4,
  config: {
    name: '[MOD-3A] HTTP — POST to Unit 3B',
    position: [1620, 320],
    onError: 'continueErrorOutput',
    parameters: {
      method: 'POST',
      url: expr("{{ ($env.PIPELINE_WEBHOOK_BASE_URL || 'http://localhost:5678') + '/webhook/api/mod3/extract-hashtags' }}"),
      sendBody: true, contentType: 'json', specifyBody: 'json',
      jsonBody: expr("{{ JSON.stringify({ brand_id: $('[MOD-3A] Code — build ig_posts INSERT SQL').item.json.brand_id, canonical_name: $('[MOD-3A] Code — build ig_posts INSERT SQL').item.json.canonical_name, ig_handle: $('[MOD-3A] Code — build ig_posts INSERT SQL').item.json.ig_handle }) }}"),
      options: { timeout: 30000 }
    }
  },
  output: [{ ok: true }]
});

const aRespond = node({
  type: 'n8n-nodes-base.respondToWebhook',
  version: 1.5,
  config: {
    name: '[MOD-3A] Respond 200',
    position: [1180, 560],
    parameters: { respondWith: 'json', responseBody: expr('{{ JSON.stringify({ ok: true, unit: \"3a\" }) }}'), options: { responseCode: 200 } }
  },
  output: [{ ok: true }]
});

// ═════════════════════════════════════════════════════════════════════════════
// UNIT 3B — Campaign Hashtag Extraction
// ═════════════════════════════════════════════════════════════════════════════
const bWebhook = trigger({
  type: 'n8n-nodes-base.webhook',
  version: 2.1,
  config: {
    name: '[MOD-3B] Webhook — hashtag extraction',
    position: [-400, 800],
    parameters: { httpMethod: 'POST', path: 'api/mod3/extract-hashtags', responseMode: 'responseNode', options: {} }
  },
  output: [{ body: { brand_id: 'uuid', ig_handle: 'brand' } }]
});

const bSelect = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: '[MOD-3B] Postgres — SELECT brand posts 365d',
    position: [-160, 800],
    onError: 'continueErrorOutput',
    parameters: {
      operation: 'executeQuery',
      query: "SELECT post_id, brand_id, caption, hashtags, tagged_accounts, posted_at, post_type, engagement_rate AS er, content_type, seasonal_tag, has_offer, offer_type, discount_pct, likes, comments FROM pipeline.ig_posts WHERE brand_id = $1::uuid AND poster_type='brand' AND posted_at >= now() - interval '365 days' ORDER BY posted_at DESC",
      options: { queryReplacement: expr('={{ $json.body ? $json.body.brand_id : $json.brand_id }}') }
    },
    credentials: { postgres: newCredential('Postgres account 2') }
  },
  output: [{ brand_id: 'uuid', hashtags: ['#x'], er: 1.2 }]
});

const bScoreFilter = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: '[MOD-3B] Code — score + filter campaign hashtags',
    position: [80, 800],
    parameters: {
      mode: 'runOnceForAllItems',
      jsCode: [
        "const posts = $input.all().map(i=>i.json);",
        "const meta = $('[MOD-3B] Webhook — hashtag extraction').first().json;",
        "const brand_id = (meta.body?meta.body.brand_id:meta.brand_id) || (posts[0]&&posts[0].brand_id);",
        "const canonical_name = meta.body?meta.body.canonical_name:meta.canonical_name;",
        "if (!posts.length) return [{ json: { _no_campaign_hashtags: true, brand_id } }];",
        "const score = {};",
        "posts.forEach(p => (p.hashtags||[]).forEach(tag => {",
        "  if(!score[tag]) score[tag] = { tag, frequency:0, total_likes:0, posts:[] };",
        "  score[tag].frequency++; score[tag].total_likes += p.likes||0;",
        "  score[tag].posts.push({ posted_at: p.posted_at, er: p.er });",
        "}));",
        "const generic=['#reels','#viral','#trending','#instagood','#explore','#instagram','#india','#love','#fashion','#beauty','#skincare','#lifestyle','#ootd','#photooftheday','#igdaily','#picoftheday','#style','#motivation','#happy','#bhfyp','#fyp','#foryou','#makeup','#hair','#fitness','#food','#travel','#nature','#art'];",
        "const patterns=[/x[a-z]/i,/(campaign|fest|drop|launch|day|week|edition|sale|collab|giveaway|challenge)/i,/(new|introducing|launched?|meet|presenting|announcing)/i,/(diwali|holi|valentine|christmas|navratri|independence|rakhi)/i];",
        "const picked = Object.values(score).filter(h => {",
        "  const tag=h.tag; const isGeneric=generic.includes(tag.toLowerCase()); const isShort=tag.replace('#','').length<5;",
        "  const isBrand=patterns.some(p=>p.test(tag)); const isFreq=h.frequency>=2;",
        "  return !isGeneric && !isShort && (isBrand || isFreq);",
        "}).slice(0,20);",
        "if(!picked.length) return [{ json: { _no_campaign_hashtags: true, brand_id, canonical_name } }];",
        "return picked.map(h => {",
        "  const dates=(h.posts||[]).map(p=>new Date(p.posted_at)).filter(d=>!isNaN(d));",
        "  return { json: { tag:h.tag, brand_id, canonical_name, frequency:h.frequency, start_date: dates.length?new Date(Math.min(...dates)).toISOString().substring(0,10):null, end_date: dates.length?new Date(Math.max(...dates)).toISOString().substring(0,10):null, brand_post_count: h.posts.length, avg_er: parseFloat((h.posts.reduce((a,p)=>a+(p.er||0),0)/(h.posts.length||1)).toFixed(4)) } };",
        "});"
      ].join('\n')
    }
  },
  output: [{ tag: '#brandxdiwali', brand_id: 'uuid', start_date: '2025-01-01' }]
});

const bHasTags = ifElse({
  version: 2.3,
  config: {
    name: '[MOD-3B] IF — campaign hashtags?',
    position: [300, 800],
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
        conditions: [{ leftValue: expr('{{ $json._no_campaign_hashtags }}'), rightValue: true, operator: { type: 'boolean', operation: 'notTrue', singleValue: true } }],
        combinator: 'and'
      }
    }
  }
});

const bBatch = splitInBatches({
  version: 3,
  config: { name: '[MOD-3B] Split In Batches — one hashtag', position: [520, 800], parameters: { batchSize: 1 } }
});

const bHashtagScrape = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.4,
  config: {
    name: '[MOD-3B] Apify — Instagram hashtag scraper',
    position: [760, 960],
    onError: 'continueErrorOutput',
    parameters: {
      method: 'POST',
      url: expr("{{ ($env.APIFY_API_BASE || 'https://api.apify.com/v2') + '/acts/' + ($env.APIFY_ACTOR_IG_HASHTAG || 'apify~instagram-hashtag-scraper') + '/run-sync-get-dataset-items?token=' + $env.APIFY_API_KEY + '&timeout=120' }}"),
      sendBody: true, contentType: 'json', specifyBody: 'json',
      jsonBody: expr("{{ JSON.stringify({ hashtags: [$json.tag.replace('#','')], resultsLimit: 200, scrapePostsUntilDate: $json.start_date }) }}"),
      options: { timeout: 150000 }
    }
  },
  output: [{ ownerUsername: 'creator', caption: '#ad', likesCount: 50, commentsCount: 2 }]
});

const bClassify = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: '[MOD-3B] Code — filter window + classify + aggregate',
    position: [980, 960],
    parameters: {
      mode: 'runOnceForAllItems',
      jsCode: [
        "const ctx = $('[MOD-3B] Split In Batches — one hashtag').item.json;",
        "const raw = $input.all().map(i=>i.json);",
        "const hp = raw.length===1 && Array.isArray(raw[0]) ? raw[0] : raw;",
        "const brandHandle = (($('[MOD-3B] Webhook — hashtag extraction').first().json.body||{}).ig_handle || $('[MOD-3B] Webhook — hashtag extraction').first().json.ig_handle || '').toLowerCase();",
        "const ws=new Date(ctx.start_date); ws.setDate(ws.getDate()-7);",
        "const we=new Date(ctx.end_date||Date.now()); we.setDate(we.getDate()+7);",
        "const purchaseKws=['where to buy','link in bio','how to order','how much','price','just ordered','bought this','getting this'];",
        "const items = (hp||[]).filter(p=>p&&typeof p==='object').filter(p=>{ const d=new Date(p.timestamp||p.takenAtTimestamp*1000); return d>=ws && d<=we; }).map(p=>{",
        "  const handle=(p.ownerUsername||p.username||'').toLowerCase();",
        "  const caption=(p.caption||'').toLowerCase();",
        "  const isPaid=['#ad','#sponsored','#paidpartnership','#partner','#collab','paid partnership'].some(m=>caption.includes(m));",
        "  const isGift=caption.includes('#gifted')||caption.includes('gifted by');",
        "  const isCollab=isPaid||isGift||caption.includes(' x ')||caption.includes('collaboration')||caption.includes('partnered');",
        "  const poster_type= handle===brandHandle?'brand': isCollab?'influencer':'ugc';",
        "  const likes=p.likesCount||p.likes||0, comments=p.commentsCount||p.comments||0;",
        "  const followers=p.ownerFollowersCount||p.poster_followers||0;",
        "  const er=followers>0?parseFloat(((likes+comments)/followers*100).toFixed(4)):0;",
        "  const pintent=(p.latestComments||[]).map(c=>(c.text||'').toLowerCase()).filter(c=>purchaseKws.some(k=>c.includes(k))).length;",
        "  return { handle, poster_type, is_paid_collab:isCollab, collab_type: isPaid?'paid':isGift?'gifted':isCollab?'unknown':null, likes, comments, poster_followers:followers, er, purchase_intent_count:pintent, post_url:p.url||'', post_type:(p.type==='Video'||p.videoViewCount>0)?'reel':'image' };",
        "});",
        "if(!items.length) return [{ json: { _empty:true, tag:ctx.tag, brand_id:ctx.brand_id } }];",
        "const brand=items.filter(i=>i.poster_type==='brand'), inf=items.filter(i=>i.poster_type==='influencer'), ugc=items.filter(i=>i.poster_type==='ugc');",
        "const tl=items.reduce((a,i)=>a+i.likes,0), tc=items.reduce((a,i)=>a+i.comments,0), tf=items.reduce((a,i)=>a+i.poster_followers,0);",
        "const avgEr=tf>0?parseFloat(((tl+tc)/tf*100).toFixed(4)):0;",
        "const best=items.reduce((b,i)=>i.er>(b?b.er:0)?i:b,null);",
        "const tagLower=ctx.tag.toLowerCase();",
        "const campaign_type=/sale|discount|off|deal/i.test(tagLower)?'discount':/launch|new|drop|introducing/i.test(tagLower)?'product_launch':/diwali|holi|valentine|christmas|navratri/i.test(tagLower)?'seasonal':/collab|x[a-z]/i.test(tagLower)?'collab':/giveaway|win|contest/i.test(tagLower)?'ugc':'awareness';",
        "const seasonal_tag=['diwali','holi','valentine','christmas','navratri','independence','rakhi','new year'].find(s=>tagLower.includes(s))||null;",
        "return [{ json: { brand_id:ctx.brand_id, canonical_name:ctx.canonical_name, primary_hashtag:ctx.tag, campaign_name:ctx.tag.replace('#',''), campaign_type, seasonal_tag, start_date:ctx.start_date, end_date:ctx.end_date, duration_days: (ctx.start_date&&ctx.end_date)?Math.ceil((new Date(ctx.end_date)-new Date(ctx.start_date))/86400000):0, brand_post_count:brand.length, influencer_post_count:inf.length, total_ugc_post_count:ugc.length, total_post_count:items.length, total_reach:tf, total_likes:tl, total_comments:tc, total_engagement:tl+tc, avg_er:avgEr, best_post_url:best?best.post_url:'', best_post_type:best?best.post_type:'', best_post_er:best?best.er:0, best_post_creator:best?best.handle:'', purchase_intent_count:items.reduce((a,i)=>a+i.purchase_intent_count,0), secondary_ugc_count:ugc.length, influencer_handles:[...new Set(inf.map(i=>i.handle))], has_offer:/sale|off|discount|cashback|free/i.test(tagLower), _posts:items } }];"
      ].join('\n')
    }
  },
  output: [{ brand_id: 'uuid', primary_hashtag: '#x', total_post_count: 10 }]
});

const bBuildSql = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: '[MOD-3B] Code — build campaign + posts SQL',
    position: [1200, 960],
    parameters: {
      mode: 'runOnceForAllItems',
      jsCode: [
        "const c = $input.first().json;",
        "if (c._empty) return [{ json: { _empty:true } }];",
        "const q=v=>v===null||v===undefined?'NULL':\"'\"+String(v).replace(/'/g,\"''\")+\"'\";",
        "const n=v=>v===null||v===undefined||v===''?'NULL':Number(v);",
        "const b=v=>v?'true':'false';",
        "const campaignSql=`INSERT INTO pipeline.ig_detected_campaigns (brand_id,campaign_name,primary_hashtag,campaign_type,start_date,end_date,duration_days,seasonal_tag,brand_post_count,influencer_post_count,total_ugc_post_count,total_post_count,total_reach,total_likes,total_comments,total_engagement,avg_er,best_post_url,best_post_type,best_post_er,best_post_creator,purchase_intent_count,secondary_ugc_count,has_offer) VALUES (${q(c.brand_id)}::uuid,${q(c.campaign_name)},${q(c.primary_hashtag)},${q(c.campaign_type)},${c.start_date?q(c.start_date)+'::date':'NULL'},${c.end_date?q(c.end_date)+'::date':'NULL'},${n(c.duration_days)},${q(c.seasonal_tag)},${n(c.brand_post_count)},${n(c.influencer_post_count)},${n(c.total_ugc_post_count)},${n(c.total_post_count)},${n(c.total_reach)},${n(c.total_likes)},${n(c.total_comments)},${n(c.total_engagement)},${n(c.avg_er)},${q(c.best_post_url)},${q(c.best_post_type)},${n(c.best_post_er)},${q(c.best_post_creator)},${n(c.purchase_intent_count)},${n(c.secondary_ugc_count)},${b(c.has_offer)});`;",
        "const posts=(c._posts||[]).filter(p=>p.poster_type!=='brand' && p.post_url);",
        "let postsSql='';",
        "if(posts.length){ const vals=posts.map(p=>`(${q(c.brand_id)}::uuid,${q(p.poster_type)},${q(p.handle)},${n(p.poster_followers)},${q(p.post_url)},${q(p.post_type)},${n(p.likes)},${n(p.comments)},${n(p.er)},${b(p.is_paid_collab)},${q(p.collab_type)},${n(p.purchase_intent_count)},true,${q(c.primary_hashtag)})`).join(','); postsSql=`INSERT INTO pipeline.ig_posts (brand_id,poster_type,poster_handle,poster_followers,post_url,post_type,likes,comments,engagement_rate,is_paid_collab,collab_type,purchase_intent_count,is_campaign_post,campaign_hashtag) VALUES ${vals} ON CONFLICT (post_url) DO UPDATE SET likes=EXCLUDED.likes, comments=EXCLUDED.comments, engagement_rate=EXCLUDED.engagement_rate;`; }",
        "return [{ json: { campaignSql, postsSql, brand_id:c.brand_id, primary_hashtag:c.primary_hashtag, has_posts: postsSql.length>0 } }];"
      ].join('\n')
    }
  },
  output: [{ campaignSql: 'INSERT...', postsSql: '', has_posts: false }]
});

const bInsertPosts = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: '[MOD-3B] Postgres — INSERT ig_posts (hashtag batch)',
    position: [1420, 960],
    onError: 'continueErrorOutput',
    parameters: { operation: 'executeQuery', query: expr("{{ $json.has_posts ? $json.postsSql : 'SELECT 1' }}"), options: {} },
    credentials: { postgres: newCredential('Postgres account 2') }
  },
  output: [{ ok: true }]
});

const bUpsertCampaign = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: '[MOD-3B] Postgres — INSERT ig_detected_campaigns',
    position: [1640, 960],
    onError: 'continueErrorOutput',
    parameters: { operation: 'executeQuery', query: expr('{{ $json.campaignSql }}'), options: {} },
    credentials: { postgres: newCredential('Postgres account 2') }
  },
  output: [{ ok: true }]
});

const bLog = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: '[MOD-3B] Postgres — log hashtags_processed',
    position: [760, 800],
    onError: 'continueErrorOutput',
    executeOnce: true,
    parameters: {
      operation: 'executeQuery',
      query: "INSERT INTO pipeline.pipeline_events (module, unit, event_type, event_data) VALUES ('mod3','3b','hashtags_processed', $1::jsonb)",
      options: { queryReplacement: expr("={{ JSON.stringify({ ts: $now.toISO() }) }}") }
    },
    credentials: { postgres: newCredential('Postgres account 2') }
  },
  output: [{ ok: true }]
});

const bPostNext = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.4,
  config: {
    name: '[MOD-3B] HTTP — POST to Unit 3C',
    position: [980, 800],
    onError: 'continueErrorOutput',
    executeOnce: true,
    parameters: {
      method: 'POST',
      url: expr("{{ ($env.PIPELINE_WEBHOOK_BASE_URL || 'http://localhost:5678') + '/webhook/api/mod3/collect-influencer-profiles' }}"),
      sendBody: true, contentType: 'json', specifyBody: 'json',
      jsonBody: expr("{{ JSON.stringify({ brand_id: ($('[MOD-3B] Webhook — hashtag extraction').first().json.body||{}).brand_id || $('[MOD-3B] Webhook — hashtag extraction').first().json.brand_id }) }}"),
      options: { timeout: 30000 }
    }
  },
  output: [{ ok: true }]
});

const bRespond = node({
  type: 'n8n-nodes-base.respondToWebhook',
  version: 1.5,
  config: {
    name: '[MOD-3B] Respond 200',
    position: [300, 1000],
    parameters: { respondWith: 'json', responseBody: expr('{{ JSON.stringify({ ok: true, unit: \"3b\" }) }}'), options: { responseCode: 200 } }
  },
  output: [{ ok: true }]
});

// ═════════════════════════════════════════════════════════════════════════════
// UNIT 3C — Influencer Profile Collection
// ═════════════════════════════════════════════════════════════════════════════
const cWebhook = trigger({
  type: 'n8n-nodes-base.webhook',
  version: 2.1,
  config: {
    name: '[MOD-3C] Webhook — influencer profiles',
    position: [-400, 1600],
    parameters: { httpMethod: 'POST', path: 'api/mod3/collect-influencer-profiles', responseMode: 'responseNode', options: {} }
  },
  output: [{ body: { brand_id: 'uuid' } }]
});

const cSelect = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: '[MOD-3C] Postgres — SELECT influencer handles',
    position: [-160, 1600],
    onError: 'continueErrorOutput',
    parameters: {
      operation: 'executeQuery',
      query: "SELECT p.poster_handle, p.brand_id, COUNT(*) AS post_count, MIN(p.posted_at::date) AS first_post, MAX(p.posted_at::date) AS last_post, SUM(p.likes + p.comments) AS total_engagement, ARRAY_AGG(DISTINCT p.campaign_hashtag) AS campaigns, ARRAY_AGG(DISTINCT p.collab_type) AS collab_types, SUM(p.purchase_intent_count) AS total_purchase_intent FROM pipeline.ig_posts p WHERE p.brand_id = $1::uuid AND p.poster_type='influencer' AND p.posted_at >= now() - interval '365 days' GROUP BY p.poster_handle, p.brand_id ORDER BY post_count DESC LIMIT 50",
      options: { queryReplacement: expr('={{ $json.body ? $json.body.brand_id : $json.brand_id }}') }
    },
    credentials: { postgres: newCredential('Postgres account 2') }
  },
  output: [{ poster_handle: 'creator', brand_id: 'uuid', post_count: 2 }]
});

const cDedup = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: '[MOD-3C] Code — dedupe handles, limit 50, guard',
    position: [80, 1600],
    parameters: {
      mode: 'runOnceForAllItems',
      jsCode: [
        "const rows = $input.all().map(i=>i.json).filter(r=>r.poster_handle);",
        "const meta = $('[MOD-3C] Webhook — influencer profiles').first().json;",
        "const brand_id = (meta.body?meta.body.brand_id:meta.brand_id) || (rows[0]&&rows[0].brand_id);",
        "if(!rows.length) return [{ json: { _no_influencers:true, brand_id } }];",
        "const handles=[...new Set(rows.map(r=>r.poster_handle.replace('@','')))].slice(0,50);",
        "return [{ json: { handles, brand_id, stats: rows } }];"
      ].join('\n')
    }
  },
  output: [{ handles: ['creator'], brand_id: 'uuid' }]
});

const cHasInf = ifElse({
  version: 2.3,
  config: {
    name: '[MOD-3C] IF — influencers?',
    position: [300, 1600],
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
        conditions: [{ leftValue: expr('{{ $json._no_influencers }}'), rightValue: true, operator: { type: 'boolean', operation: 'notTrue', singleValue: true } }],
        combinator: 'and'
      }
    }
  }
});

const cProfile = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.4,
  config: {
    name: '[MOD-3C] Apify — Instagram profile scraper (batch)',
    position: [520, 1520],
    onError: 'continueErrorOutput',
    parameters: {
      method: 'POST',
      url: expr("{{ ($env.APIFY_API_BASE || 'https://api.apify.com/v2') + '/acts/apify~instagram-profile-scraper/run-sync-get-dataset-items?token=' + $env.APIFY_API_KEY + '&timeout=90' }}"),
      sendBody: true, contentType: 'json', specifyBody: 'json',
      jsonBody: expr('{{ JSON.stringify({ usernames: $json.handles }) }}'),
      options: { timeout: 120000 }
    }
  },
  output: [{ username: 'creator', followersCount: 50000, biography: 'beauty' }]
});

const cParse = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: '[MOD-3C] Code — parse profiles + build upsert SQL',
    position: [740, 1520],
    parameters: {
      mode: 'runOnceForAllItems',
      jsCode: [
        "const raw = $input.all().map(i=>i.json);",
        "const profiles = raw.length===1 && Array.isArray(raw[0]) ? raw[0] : raw;",
        "const dctx = $('[MOD-3C] Code — dedupe handles, limit 50, guard').first().json;",
        "const statsByHandle={}; (dctx.stats||[]).forEach(s=>statsByHandle[(s.poster_handle||'').toLowerCase()]=s);",
        "const brand_id=dctx.brand_id;",
        "const q=v=>v===null||v===undefined?'NULL':\"'\"+String(v).replace(/'/g,\"''\")+\"'\";",
        "const n=v=>v===null||v===undefined||v===''?'NULL':Number(v);",
        "const arr=a=>!a||!a.length?\"'{}'::text[]\":'ARRAY['+a.map(q).join(',')+']::text[]';",
        "const rows=(profiles||[]).filter(p=>p&&typeof p==='object').map(p=>{",
        "  const followers=p.followersCount||(p.edge_followed_by&&p.edge_followed_by.count)||0;",
        "  const tier=followers>=1000000?'mega':followers>=500000?'macro':followers>=100000?'mid':followers>=10000?'micro':'nano';",
        "  const recent=p.latestPosts||p.recentPosts||[];",
        "  const ers=recent.map(rp=>{const l=rp.likesCount||0,c=rp.commentsCount||0;return followers>0?(l+c)/followers*100:0;}).filter(e=>e>0&&e<100);",
        "  const avg_er=ers.length?parseFloat((ers.reduce((a,b)=>a+b,0)/ers.length).toFixed(4)):null;",
        "  const bio=(p.biography||'').toLowerCase();",
        "  const cat=/beauty|makeup|skincare|glow/.test(bio)?'beauty':/fashion|style|ootd|outfit/.test(bio)?'fashion':/food|recipe|chef|foodie/.test(bio)?'food':/fitness|gym|health|wellness/.test(bio)?'wellness':/travel|wanderlust|explore/.test(bio)?'travel':/mom|parent|family|kids/.test(bio)?'family':'lifestyle';",
        "  const handle=(p.username||p.ownerUsername||'').toLowerCase();",
        "  const st=statsByHandle[handle]||{};",
        "  return { handle, name:p.fullName||'', followers, following:p.followsCount||0, posts:p.postsCount||0, tier, avg_er, cat, st };",
        "}).filter(r=>r.handle);",
        "if(!rows.length) return [{ json: { _no_influencers:true, brand_id } }];",
        "const vals=rows.map(r=>`(${q(brand_id)}::uuid,${q(r.handle)},${q(r.name)},${n(r.followers)},${n(r.following)},${n(r.posts)},${q(r.tier)},${r.avg_er==null?'NULL':n(r.avg_er)},${q(r.cat)},${n(r.st.post_count||0)},${r.st.first_post?q(r.st.first_post)+'::date':'NULL'},${r.st.last_post?q(r.st.last_post)+'::date':'NULL'},${(r.st.post_count||0)>=2?'true':'false'},${n(r.st.total_engagement||0)},${n(r.st.total_purchase_intent||0)})`).join(',');",
        "const sql=`INSERT INTO pipeline.ig_influencer_collabs (brand_id,influencer_handle,influencer_name,influencer_followers,influencer_following,influencer_posts_count,influencer_tier,influencer_account_avg_er,influencer_category,total_posts_for_brand,first_collab_date,last_collab_date,is_repeat_collaborator,total_likes_for_brand,total_purchase_intent_comments) VALUES ${vals} ON CONFLICT (brand_id, influencer_handle) DO UPDATE SET influencer_followers=EXCLUDED.influencer_followers, influencer_tier=EXCLUDED.influencer_tier, total_posts_for_brand=EXCLUDED.total_posts_for_brand, last_collab_date=EXCLUDED.last_collab_date;`;",
        "return [{ json: { sql, brand_id, influencer_count: rows.length } }];"
      ].join('\n')
    }
  },
  output: [{ sql: 'INSERT...', brand_id: 'uuid', influencer_count: 1 }]
});

const cUpsert = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: '[MOD-3C] Postgres — UPSERT ig_influencer_collabs',
    position: [960, 1520],
    onError: 'continueErrorOutput',
    parameters: { operation: 'executeQuery', query: expr('{{ $json.sql }}'), options: {} },
    credentials: { postgres: newCredential('Postgres account 2') }
  },
  output: [{ ok: true }]
});

const cLog = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: '[MOD-3C] Postgres — log influencer_profiles_collected',
    position: [1180, 1520],
    onError: 'continueErrorOutput',
    parameters: {
      operation: 'executeQuery',
      query: "INSERT INTO pipeline.pipeline_events (module, unit, event_type, event_data) VALUES ('mod3','3c','influencer_profiles_collected', $1::jsonb)",
      options: { queryReplacement: expr("={{ JSON.stringify({ brand_id: $('[MOD-3C] Code — parse profiles + build upsert SQL').item.json.brand_id, influencer_count: $('[MOD-3C] Code — parse profiles + build upsert SQL').item.json.influencer_count }) }}") }
    },
    credentials: { postgres: newCredential('Postgres account 2') }
  },
  output: [{ ok: true }]
});

const cPostNext = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.4,
  config: {
    name: '[MOD-3C] HTTP — POST to Unit 3D',
    position: [1400, 1520],
    onError: 'continueErrorOutput',
    parameters: {
      method: 'POST',
      url: expr("{{ ($env.PIPELINE_WEBHOOK_BASE_URL || 'http://localhost:5678') + '/webhook/api/mod3/synthesise' }}"),
      sendBody: true, contentType: 'json', specifyBody: 'json',
      jsonBody: expr("{{ JSON.stringify({ brand_id: $('[MOD-3C] Code — parse profiles + build upsert SQL').item.json.brand_id }) }}"),
      options: { timeout: 30000 }
    }
  },
  output: [{ ok: true }]
});

const cRespond = node({
  type: 'n8n-nodes-base.respondToWebhook',
  version: 1.5,
  config: {
    name: '[MOD-3C] Respond 200',
    position: [300, 1760],
    parameters: { respondWith: 'json', responseBody: expr('{{ JSON.stringify({ ok: true, unit: \"3c\" }) }}'), options: { responseCode: 200 } }
  },
  output: [{ ok: true }]
});

// ═════════════════════════════════════════════════════════════════════════════
// UNIT 3D — Campaign Synthesis
// ═════════════════════════════════════════════════════════════════════════════
const dWebhook = trigger({
  type: 'n8n-nodes-base.webhook',
  version: 2.1,
  config: {
    name: '[MOD-3D] Webhook — synthesis',
    position: [-400, 2200],
    parameters: { httpMethod: 'POST', path: 'api/mod3/synthesise', responseMode: 'responseNode', options: {} }
  },
  output: [{ body: { brand_id: 'uuid' } }]
});

const dSelect = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: '[MOD-3D] Postgres — SELECT aggregates',
    position: [-160, 2200],
    onError: 'continueErrorOutput',
    parameters: {
      operation: 'executeQuery',
      query: "SELECT (SELECT COUNT(*) FROM pipeline.ig_detected_campaigns WHERE brand_id=$1::uuid) AS total_campaigns, (SELECT COUNT(*) FROM pipeline.ig_posts WHERE brand_id=$1::uuid AND poster_type='brand') AS total_brand_posts, (SELECT COUNT(*) FROM pipeline.ig_posts WHERE brand_id=$1::uuid AND poster_type='influencer') AS total_influencer_collabs, (SELECT COALESCE(SUM(likes+comments),0) FROM pipeline.ig_posts WHERE brand_id=$1::uuid AND poster_type='brand') AS total_engagement_1y, (SELECT COALESCE(AVG(engagement_rate),0) FROM pipeline.ig_posts WHERE brand_id=$1::uuid AND poster_type='brand' AND is_campaign_post=true) AS avg_er_campaign, (SELECT COALESCE(AVG(engagement_rate),0) FROM pipeline.ig_posts WHERE brand_id=$1::uuid AND poster_type='brand' AND is_campaign_post=false) AS avg_er_non_campaign, (SELECT COUNT(*) FROM pipeline.ig_influencer_collabs WHERE brand_id=$1::uuid) AS influencer_count, (SELECT campaign_name FROM pipeline.ig_detected_campaigns WHERE brand_id=$1::uuid ORDER BY avg_er DESC LIMIT 1) AS best_campaign_name, (SELECT MAX(avg_er) FROM pipeline.ig_detected_campaigns WHERE brand_id=$1::uuid) AS best_campaign_er, (SELECT canonical_name FROM pipeline.brands WHERE brand_id=$1::uuid) AS canonical_name, (SELECT priority_tier FROM pipeline.brands WHERE brand_id=$1::uuid) AS priority_tier, $1::uuid AS brand_id",
      options: { queryReplacement: expr('={{ $json.body ? $json.body.brand_id : $json.brand_id }}') }
    },
    credentials: { postgres: newCredential('Postgres account 2') }
  },
  output: [{ brand_id: 'uuid', total_campaigns: 3, best_campaign_name: 'x', best_campaign_er: 2.1 }]
});

const dBuildSql = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: '[MOD-3D] Code — build ig_campaign_intelligence UPSERT',
    position: [80, 2200],
    parameters: {
      mode: 'runOnceForAllItems',
      jsCode: [
        "const r = $input.first().json;",
        "const q=v=>v===null||v===undefined?'NULL':\"'\"+String(v).replace(/'/g,\"''\")+\"'\";",
        "const n=v=>v===null||v===undefined||v===''?'NULL':Number(v);",
        "const sql=`INSERT INTO pipeline.ig_campaign_intelligence (brand_id,total_campaigns_detected,total_influencer_collabs,total_brand_posts_1y,total_engagement_1y,avg_er_campaign_posts,avg_er_non_campaign_posts,best_campaign_name,best_campaign_er) VALUES (${q(r.brand_id)}::uuid,${n(r.total_campaigns)},${n(r.total_influencer_collabs)},${n(r.total_brand_posts)},${n(r.total_engagement_1y)},${n(r.avg_er_campaign)},${n(r.avg_er_non_campaign)},${q(r.best_campaign_name)},${n(r.best_campaign_er)});`;",
        "return [{ json: { sql, brand_id:r.brand_id, canonical_name:r.canonical_name, priority_tier:r.priority_tier, total_campaigns:r.total_campaigns, total_brand_posts:r.total_brand_posts, influencer_count:r.influencer_count, best_campaign_name:r.best_campaign_name, best_campaign_er:r.best_campaign_er, avg_er_campaign:r.avg_er_campaign } }];"
      ].join('\n')
    }
  },
  output: [{ sql: 'INSERT...', brand_id: 'uuid' }]
});

const dUpsert = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: '[MOD-3D] Postgres — UPSERT ig_campaign_intelligence',
    position: [300, 2200],
    onError: 'continueErrorOutput',
    parameters: { operation: 'executeQuery', query: expr('{{ $json.sql }}'), options: {} },
    credentials: { postgres: newCredential('Postgres account 2') }
  },
  output: [{ ok: true }]
});

const dMarkComplete = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: '[MOD-3D] Postgres — mark mod3_complete',
    position: [520, 2200],
    onError: 'continueErrorOutput',
    parameters: {
      operation: 'executeQuery',
      query: "UPDATE pipeline.brands SET pipeline_status = pipeline_status || ('{\"mod3_complete\":true,\"mod3_completed_at\":\"' || now()::text || '\",\"mod4_ready\":true}')::jsonb, updated_at = now() WHERE brand_id = $1::uuid",
      options: { queryReplacement: expr("={{ $('[MOD-3D] Code — build ig_campaign_intelligence UPSERT').item.json.brand_id }}") }
    },
    credentials: { postgres: newCredential('Postgres account 2') }
  },
  output: [{ ok: true }]
});

const dLog = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.6,
  config: {
    name: '[MOD-3D] Postgres — log mod3_synthesised',
    position: [740, 2200],
    onError: 'continueErrorOutput',
    parameters: {
      operation: 'executeQuery',
      query: "INSERT INTO pipeline.pipeline_events (module, unit, event_type, event_data) VALUES ('mod3','3d','mod3_synthesised', $1::jsonb)",
      options: { queryReplacement: expr("={{ JSON.stringify({ brand_id: $('[MOD-3D] Code — build ig_campaign_intelligence UPSERT').item.json.brand_id, ts: $now.toISO() }) }}") }
    },
    credentials: { postgres: newCredential('Postgres account 2') }
  },
  output: [{ ok: true }]
});

const dPostOutput = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.4,
  config: {
    name: '[MOD-3D] HTTP — POST to Unit 3G',
    position: [960, 2200],
    onError: 'continueErrorOutput',
    parameters: {
      method: 'POST',
      url: expr("{{ ($env.PIPELINE_WEBHOOK_BASE_URL || 'http://localhost:5678') + '/webhook/api/mod3/write-output' }}"),
      sendBody: true, contentType: 'json', specifyBody: 'json',
      jsonBody: expr("{{ JSON.stringify({ brand_id: $('[MOD-3D] Code — build ig_campaign_intelligence UPSERT').item.json.brand_id }) }}"),
      options: { timeout: 30000 }
    }
  },
  output: [{ ok: true }]
});

const dSlack = node({
  type: 'n8n-nodes-base.slack',
  version: 2.5,
  config: {
    name: '[MOD-3D] Slack — campaign analysis complete',
    position: [960, 2400],
    parameters: {
      resource: 'message', operation: 'post', select: 'channel',
      channelId: { __rl: true, mode: 'name', value: '#brand-discovery' },
      messageType: 'text',
      text: expr("✅ *Campaign Analysis Done* — {{ $('[MOD-3D] Code — build ig_campaign_intelligence UPSERT').item.json.canonical_name }} | {{ $('[MOD-3D] Code — build ig_campaign_intelligence UPSERT').item.json.priority_tier }}\n📊 Campaigns: {{ $('[MOD-3D] Code — build ig_campaign_intelligence UPSERT').item.json.total_campaigns }} | Posts: {{ $('[MOD-3D] Code — build ig_campaign_intelligence UPSERT').item.json.total_brand_posts }} | Influencers: {{ $('[MOD-3D] Code — build ig_campaign_intelligence UPSERT').item.json.influencer_count }}\n🏆 Best: {{ $('[MOD-3D] Code — build ig_campaign_intelligence UPSERT').item.json.best_campaign_name }} (ER {{ $('[MOD-3D] Code — build ig_campaign_intelligence UPSERT').item.json.best_campaign_er }}%)"),
      otherOptions: {}
    },
    credentials: { slackApi: newCredential('Slack') }
  },
  output: [{ ok: true }]
});

const dRespond = node({
  type: 'n8n-nodes-base.respondToWebhook',
  version: 1.5,
  config: {
    name: '[MOD-3D] Respond 200',
    position: [300, 2400],
    parameters: { respondWith: 'json', responseBody: expr('{{ JSON.stringify({ ok: true, unit: \"3d\" }) }}'), options: { responseCode: 200 } }
  },
  output: [{ ok: true }]
});

// ─────────────────────────────────────────────────────────────────────────────
// Sticky notes
// ─────────────────────────────────────────────────────────────────────────────
const noteScope = sticky('## Instagram Only\nThis module collects exclusively Instagram-native data. No Meta Ad Library, no Google Ads, no SimilarWeb. All signals from posts, hashtags, and captions only.', [], { color: 5, position: [-700, -200], width: 280, height: 160 });
const noteGate = sticky('## Entry Gate\nReads brands WHERE mod2_complete=true AND mod3_started=false AND ig_handle IS NOT NULL. Loops 10 brands at a time and dispatches each to Unit 3A.', [], { color: 4, position: [-700, 100], width: 280, height: 160 });

// ═════════════════════════════════════════════════════════════════════════════
// COMPOSE
// ═════════════════════════════════════════════════════════════════════════════
export default workflow('mod-3a-instagram-campaign-collection', 'MOD-3A — Instagram Campaign Collection')
  // config preview chain
  .add(cfgTrigger).to(configNode)
  // orchestrator
  .add(orchTrigger)
  .to(orchSelect.onError(errFormat.to(errSlack).to(errPg)))
  .to(orchGuard)
  .to(orchSkipCheck
    .onTrue(orchSkipSlack)
    .onFalse(orchBatch
      .onDone(orchSummary)
      .onEachBatch(orchMarkStarted.onError(errFormat)
        .to(orchPostCollect.onError(errFormat))
        .to(orchLogDispatch.onError(errFormat))
        .to(nextBatch(orchBatch)))))
  // unit 3A
  .add(aWebhook)
  .to(aNormalize)
  .to(aProfile.onError(errFormat))
  .to(aPosts.onError(errFormat))
  .to(aEnrich)
  .to(aHasPosts
    .onTrue(aBuildInsert
      .to(aInsert.onError(errFormat))
      .to(aLog.onError(errFormat))
      .to(aPostNext.onError(errFormat))
      .to(aRespond))
    .onFalse(aRespond))
  // unit 3B
  .add(bWebhook)
  .to(bSelect.onError(errFormat))
  .to(bScoreFilter)
  .to(bHasTags
    .onTrue(bBatch
      .onDone(bLog.onError(errFormat)
        .to(bPostNext.onError(errFormat))
        .to(bRespond))
      .onEachBatch(bHashtagScrape.onError(errFormat)
        .to(bClassify)
        .to(bBuildSql)
        .to(bInsertPosts.onError(errFormat))
        .to(bUpsertCampaign.onError(errFormat))
        .to(nextBatch(bBatch))))
    .onFalse(bRespond))
  // unit 3C
  .add(cWebhook)
  .to(cSelect.onError(errFormat))
  .to(cDedup)
  .to(cHasInf
    .onTrue(cProfile.onError(errFormat)
      .to(cParse)
      .to(cUpsert.onError(errFormat))
      .to(cLog.onError(errFormat))
      .to(cPostNext.onError(errFormat))
      .to(cRespond))
    .onFalse(cRespond))
  // unit 3D
  .add(dWebhook)
  .to(dSelect.onError(errFormat))
  .to(dBuildSql)
  .to(dUpsert.onError(errFormat))
  .to(dMarkComplete.onError(errFormat))
  .to(dLog.onError(errFormat))
  .to(dPostOutput.onError(errFormat))
  .to(dSlack)
  .to(dRespond)
  .add(noteScope)
  .add(noteGate);
