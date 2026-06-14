

# CLAUDE.md — Module 3: Instagram Campaign Intelligence Pipeline
## Instructions for Claude Code to build this workflow in n8n via MCP

---

## 0. AUTONOMOUS EXECUTION RULES — READ FIRST

You are Claude Code operating in **fully autonomous mode**.

- **Never pause to ask for confirmation.** Execute every step in sequence.
- **Never ask for permission** to create a workflow, write a node, run a query, or call a credential.
- **On credential errors:** run `list_credentials` immediately, pick the closest match by name, rewire, and retry.
- **On validation errors:** read the error, fix the node, re-run `validate_workflow`, and continue.
- **On Apify actor errors:** retry once with a longer timeout. If it fails again, write `{ _apify_failed: true }` and continue — do not stop the workflow.
- **On empty Instagram results:** return `{ _no_posts: true }` and skip downstream nodes using an IF guard. Do not stop.
- **On Google Sheets errors:** retry once. If it fails again, write the row to a local JSON fallback file and continue.
- **The only acceptable terminal state is:** both workflows created, tested with no red nodes, at least one brand's data visible in all four CSV/sheet outputs, and a Slack confirmation sent.
- **Report only at the end** — one structured summary of what was built, what was wired, what succeeded, and what needs manual attention.

---

## 1. PRE-BUILD CHECKLIST — run all before writing any node

```
1. get_sdk_reference
2. get_suggested_nodes — run separately for:
   "schedule trigger", "webhook", "code", "http request",
   "postgres", "slack", "google sheets", "if", "split in batches",
   "merge", "wait", "apify", "set", "item lists"
3. get_node_types — for every node type returned above
4. list_credentials — save full output; reference throughout build
5. search_workflows — confirm MOD-1 and MOD-2 exist (do not modify them)
```

---

## 2. SCOPE — INSTAGRAM ONLY

This module collects **only Instagram-native data** for the past **365 days**.

**What is collected:**
- Every post and reel from the brand's own Instagram account (1 year)
- All campaign-specific hashtags extracted from those posts
- All public posts under each campaign hashtag (UGC + influencer + organic reach)
- Every influencer who tagged the brand or used a campaign hashtag in a collab context
- Per-post engagement metrics for brand posts and all influencer collab posts

**What is NOT collected:**
- Facebook Ad Library or Meta paid ad data
- Google Ads or Google Transparency Center
- SimilarWeb or any web traffic data
- LinkedIn, YouTube, Twitter, or any other platform
- Any paid API beyond Apify's Instagram actors

**Data horizon:** Last 365 days from the date of execution. All date filters use `now() - interval '365 days'`.

---

## 3. WORKFLOW IDENTITIES

| Field | Workflow A | Workflow B |
|---|---|---|
| Name | `MOD-3A — Instagram Campaign Collection` | `MOD-3B — Campaign Output: CSV + Sheets` |
| Tags | `mod3`, `instagram`, `campaign`, `d2c` | `mod3`, `output`, `csv`, `sheets`, `d2c` |
| Active on deploy | `false` | `false` |

---

## 4. GLOBAL CONFIG NODE

Name: `[GLOBAL] Config — MOD3 Instagram campaign settings`
Type: Code node. Position: `[100, 100]`.

```javascript
const config = {
  webhook_base_url:    $env.PIPELINE_WEBHOOK_BASE_URL || 'http://localhost:5678',
  postgres_schema:     'pipeline',
  slack_channel:       $env.SLACK_CHANNEL_DISCOVERY   || '#brand-discovery',
  slack_alerts:        $env.SLACK_CHANNEL_ALERTS       || '#pipeline-alerts',

  // Google Sheets output
  google_sheets_id:    $env.MOD3_GOOGLE_SHEETS_ID,
  sheets: {
    campaigns:    'Campaigns',
    posts:        'Posts Log',
    influencers:  'Influencer Log',
    brands:       'Brand Summary'
  },

  // Collection settings
  lookback_days:           365,
  max_posts_per_brand:     500,
  max_hashtag_posts:       200,   // per campaign hashtag
  max_influencers:         50,    // max influencer profiles to scrape per brand
  campaign_cluster_days:   21,    // posts within 21 days sharing a hashtag = one campaign
  min_posts_for_campaign:  3,     // minimum posts to qualify as a campaign
  batch_size:              10,

  // Apify actors — Instagram only
  actors: {
    ig_profile:    $env.APIFY_ACTOR_IG_PROFILE  || 'apify/instagram-profile-scraper',
    ig_posts:      $env.APIFY_ACTOR_IG_POSTS    || 'apify/instagram-scraper',
    ig_hashtag:    $env.APIFY_ACTOR_IG_HASHTAG  || 'apify/instagram-hashtag-scraper',
    ig_post_detail:$env.APIFY_ACTOR_IG_POST     || 'apify/instagram-post-scraper'
  },

  // Detection keyword libraries
  paid_collab_markers: [
    '#ad','#sponsored','#paidpartnership','#gifted',
    '#collab','paid partnership','in collaboration with',
    '#promotion','#partner','#brandambassador'
  ],
  purchase_intent_keywords: [
    'where to buy','link in bio','how to order','price',
    'how much','just ordered','bought this','getting this',
    'shop now','available on','buy now','can i get this'
  ],
  campaign_hashtag_patterns: [
    /^#[a-z]+x[a-z]+/i,            // brand x influencer collabs
    /^#[a-z]+(campaign|fest|drop|launch|day|week|edition|sale|collab)/i,
    /^#(new|introducing|launched?|meet|presenting)[a-z]+/i
  ],
  generic_hashtag_exclusions: [
    '#reels','#viral','#trending','#instagood','#explore',
    '#instagram','#india','#love','#fashion','#beauty',
    '#skincare','#lifestyle','#ootd','#photooftheday'
  ],
  seasonal_keywords: [
    'diwali','holi','eid','christmas','new year','valentine',
    'raksha bandhan','independence day','republic day',
    'navratri','dussehra','great indian sale','big billion',
    'end of season','summer','monsoon','winter'
  ],
  offer_keywords: [
    'off','sale','discount','deal','save','flat','upto','extra',
    'cashback','buy 2 get','free','bogo','bundle','combo','kit'
  ],
  content_type_keywords: {
    product_launch: ['introducing','new launch','meet our','now available','launching'],
    discount:       ['off','sale','flat','discount','deal','cashback'],
    ugc_repost:     ['repost','regram','as seen','community','your story'],
    founder_content:['our story','why we','i started','journey','behind'],
    tutorial:       ['how to','tutorial','steps','guide','routine','diy'],
    testimonial:    ['review','feedback','loved by','customer story','results'],
    festive:        ['diwali','holi','celebrate','festive','occasion'],
    collab:         ['collab','x ','collaboration','together with','partnered']
  },

  // Output file paths
  output_path:  $env.PIPELINE_OUTPUT_PATH || '/pipeline-output',
  output_dir:   'mod3-instagram-campaigns',
  csv_files: {
    campaigns:   'campaigns_master.csv',
    posts:       'posts_log.csv',
    influencers: 'influencer_log.csv',
    brands:      'brand_campaign_summary.csv'
  }
};
return [{ json: config }];
```

---

## 5. ERROR HANDLER — three nodes

**Node 1** — `[GLOBAL] Error Handler — format error` (Code node)
```javascript
const item = $input.first();
return [{ json: {
  node_name:     item.json.$node?.name || 'Unknown',
  module:        'mod3',
  unit:          item.json.unit || 'unknown',
  brand_id:      item.json.brand_id || null,
  error_message: item.json.message || item.json.description || JSON.stringify(item.json).substring(0,400),
  timestamp:     new Date().toISOString()
} }];
```

**Node 2** — `[GLOBAL] Error Handler — Slack alert` (Slack node)
- Channel: `#pipeline-alerts`
- Text: `🚨 *MOD-3 Error* | {{ $json.node_name }} | {{ $json.error_message }} | {{ $json.timestamp }}`

**Node 3** — `[GLOBAL] Error Handler — Postgres log` (Postgres node)
```sql
INSERT INTO pipeline.pipeline_events (module, unit, event_type, event_data)
VALUES ('mod3', '{{ $json.unit }}', 'error', '{{ JSON.stringify($json) }}'::jsonb)
```
Terminal — no output connection.

Every HTTP Request and Postgres node: `onError: 'continueErrorOutput'` → wired to Node 1.

---

## 6. DATABASE SCHEMA ADDITIONS

```sql
-- Campaign intelligence: one row per brand per collection run
CREATE TABLE IF NOT EXISTS pipeline.ig_campaign_intelligence (
  ig_ci_id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id               UUID REFERENCES pipeline.brands(brand_id),
  collection_date        DATE DEFAULT CURRENT_DATE,
  lookback_days          INT DEFAULT 365,

  -- Brand account snapshot
  ig_followers           INT,
  ig_following           INT,
  ig_total_posts         INT,
  ig_account_avg_er      NUMERIC,     -- average ER across all posts in lookback period
  ig_top_post_format     TEXT,        -- 'reel' | 'carousel' | 'image'

  -- Campaign summary
  total_campaigns_detected  INT,
  campaigns_json            JSONB,    -- array of detected campaign summaries

  -- Influencer summary
  total_influencer_collabs  INT,
  influencer_tier_breakdown JSONB,
  avg_influencer_er         NUMERIC,
  paid_collab_count         INT,
  gifted_collab_count       INT,

  -- Content mix
  content_type_breakdown    JSONB,   -- { product_launch: N, discount: N, ... }
  seasonal_campaigns        TEXT[],
  hashtag_count_campaign    INT,     -- number of unique campaign hashtags used

  -- Engagement summary
  total_brand_posts_1y      INT,
  total_engagement_1y       BIGINT,
  avg_er_campaign_posts     NUMERIC,
  avg_er_non_campaign_posts NUMERIC,
  best_campaign_name        TEXT,
  best_campaign_er          NUMERIC,

  created_at  TIMESTAMP DEFAULT now(),
  updated_at  TIMESTAMP DEFAULT now()
);

-- One row per detected campaign
CREATE TABLE IF NOT EXISTS pipeline.ig_detected_campaigns (
  campaign_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id             UUID REFERENCES pipeline.brands(brand_id),
  campaign_name        TEXT,          -- inferred from primary hashtag or content theme
  primary_hashtag      TEXT,
  all_hashtags         TEXT[],
  campaign_type        TEXT,          -- 'product_launch'|'seasonal'|'discount'|'ugc'|'collab'|'awareness'|'tutorial'
  start_date           DATE,
  end_date             DATE,
  duration_days        INT,
  seasonal_tag         TEXT,          -- 'diwali'|'valentine'|null

  -- Volume
  brand_post_count     INT,
  influencer_post_count INT,
  total_ugc_post_count INT,           -- all hashtag posts minus brand+influencer
  total_post_count     INT,           -- brand + influencer + ugc

  -- Reach
  total_reach          BIGINT,        -- sum of poster follower counts
  influencer_total_reach BIGINT,

  -- Engagement
  total_likes          BIGINT,
  total_comments       BIGINT,
  total_engagement     BIGINT,
  avg_er               NUMERIC,
  brand_baseline_er    NUMERIC,
  er_vs_baseline       NUMERIC,       -- campaign ER minus brand baseline ER

  -- Best performing post
  best_post_url        TEXT,
  best_post_type       TEXT,
  best_post_likes      INT,
  best_post_comments   INT,
  best_post_er         NUMERIC,
  best_post_creator    TEXT,          -- 'brand' or influencer handle

  -- Purchase signals
  purchase_intent_count      INT,     -- comments with purchase intent keywords
  purchase_intent_posts      INT,     -- posts that got purchase intent comments
  secondary_ugc_count        INT,     -- posts by non-seeded users with campaign hashtag

  -- Offer
  has_offer            BOOLEAN,
  offer_type           TEXT,
  discount_depth_pct   NUMERIC,

  created_at           TIMESTAMP DEFAULT now()
);

-- One row per post (brand posts + influencer collab posts)
CREATE TABLE IF NOT EXISTS pipeline.ig_posts (
  post_id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id             UUID REFERENCES pipeline.brands(brand_id),
  campaign_id          UUID REFERENCES pipeline.ig_detected_campaigns(campaign_id),
  poster_type          TEXT,          -- 'brand' | 'influencer' | 'ugc'
  poster_handle        TEXT,
  poster_followers     INT,
  post_url             TEXT UNIQUE,
  post_shortcode       TEXT,
  post_type            TEXT,          -- 'reel' | 'carousel' | 'image' | 'story'
  posted_at            TIMESTAMP,
  caption              TEXT,
  hashtags             TEXT[],
  tagged_accounts      TEXT[],
  likes                INT,
  comments             INT,
  views                INT,           -- reels only
  saves                INT,           -- if available
  engagement_rate      NUMERIC,
  er_vs_poster_avg     NUMERIC,       -- this post's ER vs poster's account average
  content_type         TEXT,          -- classified content type
  has_offer            BOOLEAN,
  discount_pct         NUMERIC,
  is_paid_collab       BOOLEAN,
  collab_type          TEXT,          -- 'paid'|'gifted'|'unknown'|null
  purchase_intent_count INT,
  is_campaign_post     BOOLEAN,
  campaign_hashtag     TEXT,
  scraped_at           TIMESTAMP DEFAULT now()
);

-- One row per influencer who collaborated with the brand in the last 365 days
CREATE TABLE IF NOT EXISTS pipeline.ig_influencer_collabs (
  collab_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id             UUID REFERENCES pipeline.brands(brand_id),
  influencer_handle    TEXT,
  influencer_name      TEXT,
  influencer_followers INT,
  influencer_following INT,
  influencer_posts_count INT,
  influencer_tier      TEXT,          -- 'nano'|'micro'|'mid'|'macro'|'mega'
  influencer_account_avg_er NUMERIC,
  influencer_bio_keywords  TEXT[],
  influencer_category  TEXT,          -- inferred from bio + post content

  -- Collab details
  total_posts_for_brand  INT,
  first_collab_date      DATE,
  last_collab_date       DATE,
  is_repeat_collaborator BOOLEAN,     -- posted for brand 2+ times in 365 days
  collab_type            TEXT,        -- 'paid'|'gifted'|'ambassador'|'unknown'
  campaigns_involved     TEXT[],      -- list of campaign names

  -- Performance
  total_likes_for_brand    INT,
  total_comments_for_brand INT,
  avg_er_on_brand_posts    NUMERIC,
  er_vs_account_avg        NUMERIC,   -- avg brand post ER minus their account avg ER
  best_post_url            TEXT,
  best_post_er             NUMERIC,
  total_purchase_intent_comments INT,

  scraped_at TIMESTAMP DEFAULT now(),
  UNIQUE(brand_id, influencer_handle)
);

CREATE INDEX IF NOT EXISTS idx_igci_brand    ON pipeline.ig_campaign_intelligence(brand_id);
CREATE INDEX IF NOT EXISTS idx_igdc_brand    ON pipeline.ig_detected_campaigns(brand_id);
CREATE INDEX IF NOT EXISTS idx_igp_brand     ON pipeline.ig_posts(brand_id);
CREATE INDEX IF NOT EXISTS idx_igp_campaign  ON pipeline.ig_posts(campaign_id);
CREATE INDEX IF NOT EXISTS idx_igic_brand    ON pipeline.ig_influencer_collabs(brand_id);

-- Add mod3 pipeline_status keys
UPDATE pipeline.brands
SET pipeline_status = pipeline_status ||
  '{"mod3_started":false,"mod3_started_at":null,"mod3_complete":false,"mod3_completed_at":null,"mod4_ready":false}'::jsonb
WHERE NOT (pipeline_status ? 'mod3_started');
```

---

## 7. WORKFLOW A — INSTAGRAM CAMPAIGN COLLECTION

### UNIT 3-ORCHESTRATOR

**Trigger:** Schedule — cron `0 1 * * *` (daily 01:00)
**Node prefix:** `[MOD-3O]`

```
[MOD-3O] Trigger — daily orchestrator
[MOD-3O] Postgres — SELECT brands ready for mod3              ← error → Error Handler
[MOD-3O] Code — zero brands guard
[MOD-3O] Split In Batches — 10 brands at a time
    ↓ per brand
[MOD-3O] Postgres — mark mod3_started = true                  ← error → Error Handler
[MOD-3O] HTTP — POST to Unit 3A webhook                       ← error → Error Handler
[MOD-3O] Postgres — log orchestration_dispatched              ← error → Error Handler
[MOD-3O] Slack — daily run summary
```

#### Postgres — SELECT brands ready for mod3
```sql
SELECT brand_id, canonical_name, ig_handle, ig_followers,
       category, priority_tier, pipeline_status
FROM pipeline.brands
WHERE pipeline_status->>'mod2_complete' = 'true'
  AND (pipeline_status->>'mod3_started' = 'false'
       OR pipeline_status->>'mod3_started' IS NULL)
  AND ig_handle IS NOT NULL
  AND priority_tier IN ('P1','P2','P3')
ORDER BY
  CASE priority_tier WHEN 'P1' THEN 1 WHEN 'P2' THEN 2 ELSE 3 END,
  amount_crore DESC NULLS LAST
LIMIT 30
```

#### Code — zero brands guard
```javascript
const items = $input.all();
if (!items || items.length === 0) {
  return [{ json: { _skip: true, reason: 'no brands ready', ts: new Date().toISOString() } }];
}
return items;
```
If `_skip: true` → Slack node: `ℹ️ MOD-3 Orchestrator — no brands ready, skipping` → terminate.

#### Postgres — mark mod3_started = true
```sql
UPDATE pipeline.brands
SET pipeline_status = pipeline_status ||
  ('{"mod3_started":true,"mod3_started_at":"' || now()::text || '"}')::jsonb,
updated_at = now()
WHERE brand_id = $1::uuid
```

#### HTTP — POST to Unit 3A webhook
- Method: POST
- URL: `{{ ($env.PIPELINE_WEBHOOK_BASE_URL || 'http://localhost:5678') + '/webhook/api/mod3/collect-ig-posts' }}`
- Body: `{ "brand_id": "{{ $json.brand_id }}", "canonical_name": "{{ $json.canonical_name }}", "ig_handle": "{{ $json.ig_handle }}", "ig_followers": {{ $json.ig_followers }}, "category": "{{ $json.category }}", "priority_tier": "{{ $json.priority_tier }}" }`
- Timeout: 30000ms
- `onError: 'continueErrorOutput'`

---

### UNIT 3A — Brand Instagram Posts (1 Year)

**Trigger:** Webhook POST `/api/mod3/collect-ig-posts`
**Node prefix:** `[MOD-3A]`
**Purpose:** Pull all posts and reels from the brand's Instagram account for the last 365 days. This is the data foundation for all downstream units.

```
[MOD-3A] Webhook — brand posts collection
[MOD-3A] Apify — Instagram profile scraper (account stats)    ← error → Error Handler
[MOD-3A] Apify — Instagram posts scraper (1 year of posts)    ← error → Error Handler
[MOD-3A] Code — filter to last 365 days
[MOD-3A] Code — extract all hashtags and tagged accounts
[MOD-3A] Code — classify each post content type
[MOD-3A] Code — detect offer keywords and discount depth
[MOD-3A] Code — compute per-post engagement rate
[MOD-3A] Code — compute brand account average ER (baseline)
[MOD-3A] Postgres — INSERT ig_posts (brand posts batch)       ← error → Error Handler
[MOD-3A] Postgres — log ig_posts_collected                    ← error → Error Handler
[MOD-3A] HTTP — POST to Unit 3B (hashtag extraction)          ← error → Error Handler
[MOD-3A] HTTP — respond 200 OK
```

#### Apify — Instagram profile scraper (account stats)
- Method: POST
- URL: `{{ ($env.APIFY_API_BASE || 'https://api.apify.com/v2') + '/acts/' + ($env.APIFY_ACTOR_IG_PROFILE || 'apify/instagram-profile-scraper') + '/run-sync-get-dataset-items?token=' + $env.APIFY_API_KEY + '&timeout=60' }}`
- Body: `{ "usernames": ["{{ $json.ig_handle }}"] }`
- Timeout: 90000ms
- `onError: 'continueErrorOutput'`

Extract: `followersCount`, `followsCount`, `postsCount`, `biography`, `verified`, `fullName`

#### Apify — Instagram posts scraper (1 year of posts)
- Method: POST
- URL: `{{ ($env.APIFY_API_BASE || 'https://api.apify.com/v2') + '/acts/' + ($env.APIFY_ACTOR_IG_POSTS || 'apify/instagram-scraper') + '/run-sync-get-dataset-items?token=' + $env.APIFY_API_KEY + '&timeout=180' }}`
- Body:
```json
{
  "directUrls": ["https://www.instagram.com/{{ $json.ig_handle }}/"],
  "resultsType": "posts",
  "resultsLimit": 500,
  "addParentData": false,
  "scrapePostsUntilDate": "{{ new Date(Date.now() - 365*24*60*60*1000).toISOString().substring(0,10) }}"
}
```
- Timeout: 240000ms
- `onError: 'continueErrorOutput'`

#### Code — filter to last 365 days
```javascript
const posts = Array.isArray($json) ? $json : [];
if (!posts.length) return [{ json: { _no_posts: true, brand_id: $json.brand_id } }];

const cutoff = new Date(Date.now() - 365*24*60*60*1000);
const filtered = posts.filter(p => {
  const date = new Date(p.timestamp || p.takenAtTimestamp * 1000 || p.taken_at_timestamp * 1000);
  return date >= cutoff;
});
return filtered.length
  ? filtered.map(p => ({ json: { ...p, brand_id: $json.brand_id, ig_handle: $json.ig_handle, poster_type: 'brand' } }))
  : [{ json: { _no_posts: true, brand_id: $json.brand_id } }];
```

#### Code — extract all hashtags and tagged accounts
```javascript
const items = $input.all();
return items.map(item => {
  const p = item.json;
  const caption = p.caption || p.caption_text || '';

  // Extract hashtags
  const hashtags = [...(p.hashtags || []),
    ...[...caption.matchAll(/#([a-zA-Z0-9_]+)/g)].map(m => '#' + m[1].toLowerCase())
  ];
  const uniqueHashtags = [...new Set(hashtags)];

  // Extract tagged accounts
  const tagged = [...(p.taggedUsers || p.mentions || []),
    ...[...caption.matchAll(/@([a-zA-Z0-9._]+)/g)].map(m => m[1].toLowerCase())
  ];
  const uniqueTagged = [...new Set(tagged)].filter(h => h !== (p.ig_handle||'').toLowerCase());

  return { json: { ...p, hashtags: uniqueHashtags, tagged_accounts: uniqueTagged } };
});
```

#### Code — classify each post content type
```javascript
const typeMap = {
  product_launch: ['introducing','new launch','meet our','now available','launching','arrived','new drop'],
  discount:       ['off','sale','flat','discount','deal','cashback','upto','save'],
  ugc_repost:     ['repost','regram','as seen on','community loves','your story'],
  founder_content:['our story','why we','i started','journey','behind the scenes','bts'],
  tutorial:       ['how to','tutorial','steps','guide','routine','diy','try this'],
  testimonial:    ['review','feedback','loved by','customer story','results','transformation'],
  festive:        ['diwali','holi','celebrate','festive','occasion','festival'],
  collab:         ['collab','collaboration','together with','partnered with','x '],
  awareness:      []
};

const items = $input.all();
return items.map(item => {
  const text = (item.json.caption || '').toLowerCase();
  let content_type = 'awareness';
  let maxScore = 0;

  Object.entries(typeMap).forEach(([type, keywords]) => {
    const score = keywords.filter(kw => text.includes(kw)).length;
    if (score > maxScore) { maxScore = score; content_type = type; }
  });

  const seasonal_tag = ['diwali','holi','valentine','christmas','eid','navratri',
    'independence day','raksha bandhan','new year','great indian sale'].find(s => text.includes(s)) || null;

  return { json: { ...item.json, content_type, seasonal_tag } };
});
```

#### Code — detect offer keywords and discount depth
```javascript
const items = $input.all();
return items.map(item => {
  const text = (item.json.caption || '').toLowerCase();
  const pctMatch = text.match(/(\d{1,2})\s*%\s*off/i)
    || text.match(/flat\s+(\d{1,2})\s*%/i)
    || text.match(/upto?\s+(\d{1,2})/i);
  const discount_pct = pctMatch ? parseInt(pctMatch[1]) : null;
  const has_offer    = discount_pct !== null
    || ['off','sale','flat','cashback','bogo','bundle','free shipping'].some(kw => text.includes(kw));
  const offer_type   =
    /bogo|buy.+get/i.test(text) ? 'bogo'
    : /bundle|combo|kit/i.test(text) ? 'bundle'
    : /free\s*ship/i.test(text) ? 'free_shipping'
    : discount_pct ? 'discount_pct'
    : has_offer ? 'generic_offer' : null;

  return { json: { ...item.json, has_offer, offer_type, discount_pct } };
});
```

#### Code — compute per-post engagement rate
```javascript
const items = $input.all();
return items.map(item => {
  const p          = item.json;
  const likes      = p.likesCount || p.likes_count || p.likes || 0;
  const comments   = p.commentsCount || p.comments_count || p.comments || 0;
  const followers  = p.ig_followers || 1;
  const er         = parseFloat(((likes + comments) / followers * 100).toFixed(4));
  const views      = p.videoViewCount || p.video_view_count || p.videoPlayCount || null;
  const post_type  = p.type === 'Video' || p.mediaType === 'VIDEO' || views > 0 ? 'reel'
                   : (p.childPosts || p.sidecarItems || []).length > 0 ? 'carousel'
                   : 'image';
  const posted_at  = p.timestamp
    ? new Date(p.timestamp).toISOString()
    : p.takenAtTimestamp
    ? new Date(p.takenAtTimestamp * 1000).toISOString()
    : null;

  // Count purchase intent comments
  const allComments = (p.latestComments || p.comments_data || []).map(c => (c.text||c.body||'').toLowerCase());
  const purchaseKws = ['where to buy','link in bio','how to order','how much','price','just ordered','bought this','getting this'];
  const purchase_intent_count = allComments.filter(c => purchaseKws.some(kw => c.includes(kw))).length;

  return { json: {
    ...p,
    likes, comments, views, post_type, posted_at, er,
    purchase_intent_count,
    shortcode: p.shortCode || p.id || '',
    post_url:  p.url || 'https://www.instagram.com/p/' + (p.shortCode || p.id || '')
  } };
});
```

#### Code — compute brand account average ER (baseline)
```javascript
const items = $input.all();
const ers   = items.map(i => i.json.er).filter(e => e > 0 && e < 100);
const avgEr = ers.length ? parseFloat((ers.reduce((a,b) => a+b,0) / ers.length).toFixed(4)) : 0;
// Attach baseline to every post
return items.map(i => ({ json: { ...i.json, brand_baseline_er: avgEr } }));
```

#### Postgres — INSERT ig_posts (brand posts batch)
```sql
INSERT INTO pipeline.ig_posts
  (brand_id, poster_type, poster_handle, poster_followers, post_url,
   post_shortcode, post_type, posted_at, caption, hashtags, tagged_accounts,
   likes, comments, views, engagement_rate, content_type, seasonal_tag,
   has_offer, offer_type, discount_pct, purchase_intent_count, is_campaign_post)
VALUES ($1::uuid, 'brand', $2, $3, $4, $5, $6, $7::timestamptz, $8,
        $9::text[], $10::text[], $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, false)
ON CONFLICT (post_url) DO UPDATE SET
  likes = EXCLUDED.likes, comments = EXCLUDED.comments,
  engagement_rate = EXCLUDED.engagement_rate,
  purchase_intent_count = EXCLUDED.purchase_intent_count
```

---

### UNIT 3B — Campaign Hashtag Extraction and Classification

**Trigger:** Webhook POST `/api/mod3/extract-hashtags`
**Node prefix:** `[MOD-3B]`
**Purpose:** From all brand posts collected in Unit 3A, identify campaign-specific hashtags (not generic ones), then scrape all posts under each campaign hashtag to measure true campaign reach.

```
[MOD-3B] Webhook — hashtag extraction trigger
[MOD-3B] Postgres — SELECT brand posts last 365 days          ← error → Error Handler
[MOD-3B] Code — extract and score all hashtags across posts
[MOD-3B] Code — filter campaign hashtags vs generic hashtags
[MOD-3B] Code — group posts by shared campaign hashtag
[MOD-3B] Code — zero campaign hashtags guard
[MOD-3B] Split In Batches — one hashtag at a time
[MOD-3B] Apify — Instagram hashtag scraper                    ← error → Error Handler
[MOD-3B] Code — filter hashtag posts to campaign date window
[MOD-3B] Code — classify poster type (brand/influencer/ugc)
[MOD-3B] Code — compute per-post ER and purchase intent
[MOD-3B] Postgres — INSERT ig_posts (hashtag posts batch)     ← error → Error Handler
[MOD-3B] Code — aggregate campaign metrics per hashtag
[MOD-3B] Postgres — UPSERT ig_detected_campaigns             ← error → Error Handler
[MOD-3B] Postgres — log hashtags_processed                   ← error → Error Handler
[MOD-3B] HTTP — POST to Unit 3C (influencer profiles)         ← error → Error Handler
[MOD-3B] HTTP — respond 200 OK
```

#### Postgres — SELECT brand posts last 365 days
```sql
SELECT post_id, brand_id, caption, hashtags, tagged_accounts,
       posted_at, post_type, er, content_type, seasonal_tag,
       has_offer, offer_type, discount_pct, likes, comments
FROM pipeline.ig_posts
WHERE brand_id = $1::uuid
  AND poster_type = 'brand'
  AND posted_at >= now() - interval '365 days'
ORDER BY posted_at DESC
```

#### Code — extract and score all hashtags across posts
```javascript
const posts = $input.all().map(i => i.json);
if (!posts.length) return [{ json: { _no_posts: true } }];

// Count hashtag frequency + co-occurrence with brand posts
const hashtagScore = {};
posts.forEach(post => {
  (post.hashtags || []).forEach(tag => {
    if (!hashtagScore[tag]) hashtagScore[tag] = { tag, frequency: 0, total_likes: 0, posts: [] };
    hashtagScore[tag].frequency++;
    hashtagScore[tag].total_likes += post.likes || 0;
    hashtagScore[tag].posts.push({ posted_at: post.posted_at, er: post.er });
  });
});

return Object.values(hashtagScore).map(h => ({ json: { ...h, brand_id: posts[0].brand_id, canonical_name: posts[0].canonical_name } }));
```

#### Code — filter campaign hashtags vs generic hashtags
```javascript
const genericExclusions = [
  '#reels','#viral','#trending','#instagood','#explore','#instagram',
  '#india','#love','#fashion','#beauty','#skincare','#lifestyle',
  '#ootd','#photooftheday','#igdaily','#picoftheday','#style',
  '#motivation','#happy','#bhfyp','#fyp','#foryou','#makeup',
  '#hair','#fitness','#food','#travel','#nature','#art'
];

const campaignPatterns = [
  /x[a-z]/i,                                   // brandxinfluencer
  /(campaign|fest|drop|launch|day|week|edition|sale|collab|giveaway|challenge)/i,
  /(new|introducing|launched?|meet|presenting|announcing)/i,
  /(diwali|holi|valentine|christmas|navratri|independence|rakhi)/i
];

const items = $input.all();
const campaignHashtags = items.filter(item => {
  const tag   = item.json.tag;
  const isGeneric  = genericExclusions.includes(tag.toLowerCase());
  const isShortTag = tag.replace('#','').length < 5;  // too generic
  const isBrandTag = campaignPatterns.some(p => p.test(tag));
  const isFrequent = item.json.frequency >= 2;        // used 2+ times by brand

  return !isGeneric && !isShortTag && (isBrandTag || isFrequent);
}).slice(0, 20); // max 20 campaign hashtags per brand

return campaignHashtags.length
  ? campaignHashtags
  : [{ json: { _no_campaign_hashtags: true, brand_id: items[0]?.json.brand_id } }];
```

#### Code — group posts by shared campaign hashtag
```javascript
// For each campaign hashtag, find all brand posts that used it
// This defines the campaign date window (first post → last post)
const items  = $input.all();
const byPost = {}; // grouped by primary hashtag

items.forEach(item => {
  const tag   = item.json.tag;
  const posts = item.json.posts || [];
  const dates = posts.map(p => new Date(p.posted_at)).filter(Boolean);
  byPost[tag] = {
    tag,
    brand_id:       item.json.brand_id,
    canonical_name: item.json.canonical_name,
    frequency:      item.json.frequency,
    start_date:     dates.length ? new Date(Math.min(...dates)).toISOString().substring(0,10) : null,
    end_date:       dates.length ? new Date(Math.max(...dates)).toISOString().substring(0,10) : null,
    brand_post_count: posts.length,
    avg_er:         posts.reduce((a,p) => a + (p.er||0), 0) / (posts.length||1)
  };
});

return Object.values(byPost).map(v => ({ json: v }));
```

#### Apify — Instagram hashtag scraper
- Method: POST
- URL: `{{ ($env.APIFY_API_BASE || 'https://api.apify.com/v2') + '/acts/' + ($env.APIFY_ACTOR_IG_HASHTAG || 'apify/instagram-hashtag-scraper') + '/run-sync-get-dataset-items?token=' + $env.APIFY_API_KEY + '&timeout=120' }}`
- Body:
```json
{
  "hashtags": ["{{ $json.tag.replace('#','') }}"],
  "resultsLimit": 200,
  "scrapePostsUntilDate": "{{ $json.start_date }}"
}
```
- Timeout: 150000ms
- `onError: 'continueErrorOutput'`

#### Code — filter hashtag posts to campaign date window
```javascript
const hashtag_posts = Array.isArray($json) ? $json : [];
if (!hashtag_posts.length) return [{ json: { _no_hashtag_posts: true, tag: $json.tag } }];

const windowStart = new Date($json.start_date);
const windowEnd   = new Date($json.end_date || Date.now());
// Add 7-day buffer on each side for pre/post campaign activity
windowStart.setDate(windowStart.getDate() - 7);
windowEnd.setDate(windowEnd.getDate() + 7);

const filtered = hashtag_posts.filter(p => {
  const d = new Date(p.timestamp || p.takenAtTimestamp * 1000);
  return d >= windowStart && d <= windowEnd;
});
return filtered.map(p => ({ json: { ...p, campaign_tag: $json.tag, campaign_start: $json.start_date, campaign_end: $json.end_date, brand_id: $json.brand_id } }));
```

#### Code — classify poster type (brand/influencer/ugc)
```javascript
const items       = $input.all();
const brandHandle = items[0]?.json.ig_handle || '';

return items.map(item => {
  const p      = item.json;
  const handle = (p.ownerUsername || p.username || '').toLowerCase();
  const caption = (p.caption || '').toLowerCase();

  const isPaidMarker = ['#ad','#sponsored','#paidpartnership','#partner','#collab','paid partnership'].some(m => caption.includes(m));
  const isGifted     = caption.includes('#gifted') || caption.includes('gifted by');
  const isCollab     = isPaidMarker || isGifted
    || caption.includes(' x ') || caption.includes('collaboration') || caption.includes('partnered');

  const poster_type = handle === brandHandle.toLowerCase() ? 'brand'
    : isCollab ? 'influencer'
    : 'ugc';

  const collab_type = isPaidMarker ? 'paid' : isGifted ? 'gifted' : isCollab ? 'unknown' : null;

  return { json: { ...p, handle, poster_type, is_paid_collab: isCollab, collab_type } };
});
```

#### Code — aggregate campaign metrics per hashtag
```javascript
const items = $input.all();
if (!items.length) return [{ json: { _empty: true } }];

const tag = items[0].json.campaign_tag;
const brandId = items[0].json.brand_id;

const brandPosts      = items.filter(i => i.json.poster_type === 'brand');
const influencerPosts = items.filter(i => i.json.poster_type === 'influencer');
const ugcPosts        = items.filter(i => i.json.poster_type === 'ugc');

const totalLikes      = items.reduce((a,i) => a + (i.json.likesCount||i.json.likes||0), 0);
const totalComments   = items.reduce((a,i) => a + (i.json.commentsCount||i.json.comments||0), 0);
const totalFollowers  = items.reduce((a,i) => a + (i.json.poster_followers||i.json.ownerFollowersCount||0), 0);
const avgEr           = totalFollowers > 0 ? parseFloat(((totalLikes+totalComments)/totalFollowers*100).toFixed(4)) : 0;

const bestPost = items.reduce((best, i) => {
  const er = i.json.er || 0;
  return er > (best?.json?.er||0) ? i : best;
}, null);

const purchaseIntentCount = items.reduce((a,i) => a + (i.json.purchase_intent_count||0), 0);
const secondaryUgc        = ugcPosts.length; // posts by non-seeded users

// Infer campaign type from tag + content
const tagLower = tag.toLowerCase();
const campaign_type = /sale|discount|off|deal/i.test(tagLower) ? 'discount'
  : /launch|new|drop|introducing/i.test(tagLower) ? 'product_launch'
  : /diwali|holi|valentine|christmas|navratri/i.test(tagLower) ? 'seasonal'
  : /collab|x[a-z]/i.test(tagLower) ? 'collab'
  : /giveaway|win|contest/i.test(tagLower) ? 'ugc'
  : 'awareness';

const seasonal_tag = ['diwali','holi','valentine','christmas','navratri','independence','rakhi','new year']
  .find(s => tagLower.includes(s)) || null;

return [{ json: {
  brand_id:               brandId,
  primary_hashtag:        tag,
  campaign_name:          tag.replace('#',''),
  campaign_type,
  seasonal_tag,
  start_date:             items[0].json.campaign_start,
  end_date:               items[0].json.campaign_end,
  duration_days:          items[0].json.campaign_start && items[0].json.campaign_end
    ? Math.ceil((new Date(items[0].json.campaign_end) - new Date(items[0].json.campaign_start)) / 86400000) : 0,
  brand_post_count:       brandPosts.length,
  influencer_post_count:  influencerPosts.length,
  total_ugc_post_count:   ugcPosts.length,
  total_post_count:       items.length,
  total_reach:            totalFollowers,
  total_likes:            totalLikes,
  total_comments:         totalComments,
  total_engagement:       totalLikes + totalComments,
  avg_er:                 avgEr,
  best_post_url:          bestPost?.json.post_url || '',
  best_post_type:         bestPost?.json.post_type || '',
  best_post_er:           bestPost?.json.er || 0,
  best_post_creator:      bestPost?.json.handle || '',
  purchase_intent_count:  purchaseIntentCount,
  secondary_ugc_count:    secondaryUgc,
  influencer_handles:     [...new Set(influencerPosts.map(i => i.json.handle))],
  has_offer:              /sale|off|discount|cashback|free/i.test(tagLower),
} }];
```

---

### UNIT 3C — Influencer Profile Collection

**Trigger:** Webhook POST `/api/mod3/collect-influencer-profiles`
**Node prefix:** `[MOD-3C]`
**Purpose:** For every influencer identified across all campaign hashtags, pull their full profile stats. Classify tier, compute ER, and record collab history with the brand.

```
[MOD-3C] Webhook — influencer profiles trigger
[MOD-3C] Postgres — SELECT all influencer handles for brand   ← error → Error Handler
[MOD-3C] Code — deduplicate handles, limit to 50
[MOD-3C] Code — zero influencers guard
[MOD-3C] Apify — Instagram profile scraper (batch handles)    ← error → Error Handler
[MOD-3C] Code — parse profile data and classify tier
[MOD-3C] Code — compute influencer stats for this brand
[MOD-3C] Postgres — UPSERT ig_influencer_collabs             ← error → Error Handler
[MOD-3C] Postgres — UPDATE ig_posts with influencer ER data  ← error → Error Handler
[MOD-3C] Postgres — log influencer_profiles_collected        ← error → Error Handler
[MOD-3C] HTTP — POST to Unit 3D (synthesis)                  ← error → Error Handler
[MOD-3C] HTTP — respond 200 OK
```

#### Postgres — SELECT all influencer handles for brand
```sql
SELECT DISTINCT p.poster_handle, p.brand_id, p.canonical_name,
  COUNT(*) as post_count,
  MIN(p.posted_at::date) as first_post,
  MAX(p.posted_at::date) as last_post,
  SUM(p.likes + p.comments) as total_engagement,
  ARRAY_AGG(DISTINCT p.campaign_hashtag) as campaigns,
  ARRAY_AGG(DISTINCT p.collab_type) as collab_types,
  SUM(p.purchase_intent_count) as total_purchase_intent
FROM pipeline.ig_posts p
WHERE p.brand_id = $1::uuid
  AND p.poster_type = 'influencer'
  AND p.posted_at >= now() - interval '365 days'
GROUP BY p.poster_handle, p.brand_id, p.canonical_name
ORDER BY post_count DESC
LIMIT 50
```

#### Apify — Instagram profile scraper (batch handles)
- Method: POST
- URL: `{{ ($env.APIFY_API_BASE || 'https://api.apify.com/v2') + '/acts/apify~instagram-profile-scraper/run-sync-get-dataset-items?token=' + $env.APIFY_API_KEY + '&timeout=90' }}`
- Body: `{ "usernames": {{ JSON.stringify($json.handles) }} }`
- Timeout: 120000ms
- `onError: 'continueErrorOutput'`

#### Code — parse profile data and classify tier
```javascript
const profiles = Array.isArray($json) ? $json : [$json];
return profiles.map(p => {
  const followers = p.followersCount || p.edge_followed_by?.count || 0;
  const tier = followers >= 1000000 ? 'mega'
    : followers >= 500000 ? 'macro'
    : followers >= 100000 ? 'mid'
    : followers >= 10000  ? 'micro'
    : 'nano';

  // Estimate account average ER from recent post data if available
  const recentPosts = p.latestPosts || p.recentPosts || [];
  const erSamples   = recentPosts.map(rp => {
    const l = rp.likesCount || 0;
    const c = rp.commentsCount || 0;
    return followers > 0 ? (l+c)/followers*100 : 0;
  }).filter(e => e > 0 && e < 100);
  const account_avg_er = erSamples.length
    ? parseFloat((erSamples.reduce((a,b)=>a+b,0)/erSamples.length).toFixed(4))
    : null;

  // Infer category from bio
  const bio = (p.biography || '').toLowerCase();
  const category =
    /beauty|makeup|skincare|glow/.test(bio) ? 'beauty'
    : /fashion|style|ootd|outfit/.test(bio) ? 'fashion'
    : /food|recipe|chef|foodie/.test(bio) ? 'food'
    : /fitness|gym|health|wellness/.test(bio) ? 'wellness'
    : /travel|wanderlust|explore/.test(bio) ? 'travel'
    : /mom|parent|family|kids/.test(bio) ? 'family'
    : 'lifestyle';

  return { json: {
    influencer_handle:   p.username || p.ownerUsername,
    influencer_name:     p.fullName || '',
    influencer_followers: followers,
    influencer_following: p.followsCount || 0,
    influencer_posts_count: p.postsCount || 0,
    influencer_tier:     tier,
    influencer_account_avg_er: account_avg_er,
    influencer_category: category,
    influencer_bio:      p.biography || ''
  } };
});
```

---

### UNIT 3D — Campaign Synthesis

**Trigger:** Webhook POST `/api/mod3/synthesise`
**Node prefix:** `[MOD-3D]`
**Purpose:** Pull all collected data for a brand, compute aggregate campaign intelligence, and mark mod3_complete.

```
[MOD-3D] Webhook — synthesis trigger
[MOD-3D] Postgres — SELECT all ig_detected_campaigns          ← error → Error Handler
[MOD-3D] Postgres — SELECT all ig_posts summary               ← error → Error Handler
[MOD-3D] Postgres — SELECT all ig_influencer_collabs          ← error → Error Handler
[MOD-3D] Code — merge all data into brand intelligence object
[MOD-3D] Code — compute content type breakdown
[MOD-3D] Code — compute influencer tier breakdown
[MOD-3D] Code — rank campaigns by performance
[MOD-3D] Code — identify best campaign + worst campaign
[MOD-3D] Postgres — UPSERT ig_campaign_intelligence           ← error → Error Handler
[MOD-3D] Code — set mod3_complete = true
[MOD-3D] Postgres — UPDATE brands pipeline_status             ← error → Error Handler
[MOD-3D] Postgres — log mod3_synthesised                      ← error → Error Handler
[MOD-3D] HTTP — POST to Unit 3G (output)                      ← error → Error Handler
[MOD-3D] Slack — brand campaign analysis complete
[MOD-3D] HTTP — respond 200 OK
```

#### Slack — brand campaign analysis complete
```
✅ *Campaign Analysis Done* — {{ canonical_name }} | {{ priority_tier }}
📊 Campaigns: {{ total_campaigns }} | Posts: {{ total_posts_1y }} | Influencers: {{ influencer_count }}
🏆 Best Campaign: {{ best_campaign_name }} (ER: {{ best_campaign_er }}%)
Avg Brand ER: {{ brand_baseline_er }}% | Campaign ER: {{ avg_er_campaign_posts }}%
```

---

## 8. WORKFLOW B — OUTPUT GENERATION

### UNIT 3G — CSV + Google Sheets Writer

**Trigger:** Webhook POST `/api/mod3/write-output`
Called by Unit 3D after synthesis.

```
[MOD-3G] Webhook — output write trigger
[MOD-3G] Postgres — SELECT full campaign intelligence for brand ← error → Error Handler
[MOD-3G] Postgres — SELECT all detected campaigns for brand    ← error → Error Handler
[MOD-3G] Postgres — SELECT all posts for brand                 ← error → Error Handler
[MOD-3G] Postgres — SELECT all influencer collabs for brand    ← error → Error Handler
[MOD-3G] Code — build Brand Summary row
[MOD-3G] Code — build Campaign rows (one per campaign)
[MOD-3G] Code — build Post Log rows (one per post)
[MOD-3G] Code — build Influencer Log rows (one per influencer)
    ↓ (parallel)
[MOD-3G] Code — write brand_campaign_summary.csv (upsert)
[MOD-3G] Code — write campaigns_master.csv (append)
[MOD-3G] Code — write posts_log.csv (append)
[MOD-3G] Code — write influencer_log.csv (append)
    ↓
[MOD-3G] Google Sheets — upsert Brand Summary tab              ← error → Error Handler
[MOD-3G] Google Sheets — append Campaigns tab                  ← error → Error Handler
[MOD-3G] Google Sheets — append Posts Log tab                  ← error → Error Handler
[MOD-3G] Google Sheets — append Influencer Log tab             ← error → Error Handler
    ↓
[MOD-3G] Postgres — log output_written                         ← error → Error Handler
[MOD-3G] Slack — output ready with sheet link
[MOD-3G] HTTP — respond 200 OK
```

#### CSV write pattern (for all four files)
Use Node.js `fs` in a Code node:
```javascript
const fs   = require('fs');
const path = require('path');

const dir  = ($env.PIPELINE_OUTPUT_PATH || '/pipeline-output') + '/mod3-instagram-campaigns';
fs.mkdirSync(dir, { recursive: true });

const file     = path.join(dir, 'campaigns_master.csv');
const exists   = fs.existsSync(file);
const headers  = Object.keys(rows[0]).join(',') + '\n';
const rowLines = rows.map(r => Object.values(r).map(v =>
  typeof v === 'string' && (v.includes(',') || v.includes('\n'))
    ? '"' + v.replace(/"/g,'""') + '"' : String(v ?? '')
).join(',')).join('\n') + '\n';

if (!exists) fs.writeFileSync(file, headers + rowLines);
else         fs.appendFileSync(file, rowLines);
```

---

## 9. CSV FILE FIELD DEFINITIONS

### FILE 1 — brand_campaign_summary.csv
One row per brand. Updated (upserted) on each run.

| Field | Description |
|---|---|
| brand_id | UUID from pipeline.brands |
| canonical_name | Brand name |
| ig_handle | Instagram handle |
| category | Brand category |
| priority_tier | P1 / P2 / P3 |
| collection_date | Date this data was collected |
| ig_followers | Current follower count |
| ig_following | Accounts followed |
| ig_total_posts_account | Total posts on account (lifetime) |
| ig_posts_last_365d | Posts in the last 365 days |
| ig_account_avg_er | Average ER across all posts in last 365d |
| ig_top_post_format | reel / carousel / image — most used format |
| total_campaigns_detected | Number of distinct campaigns found |
| total_campaign_hashtags | Unique campaign hashtags used |
| total_influencer_collabs_1y | Total influencer collab posts in last 365d |
| total_ugc_posts_1y | UGC posts under campaign hashtags |
| total_brand_posts_1y | Brand's own posts in last 365d |
| total_engagement_1y | Total likes + comments across all brand posts |
| avg_er_campaign_posts | Average ER on posts tagged with a campaign hashtag |
| avg_er_non_campaign_posts | Average ER on regular non-campaign posts |
| best_campaign_name | Campaign with highest average ER |
| best_campaign_er | That campaign's average ER |
| best_campaign_type | Type of the best campaign |
| worst_campaign_name | Campaign with lowest ER |
| worst_campaign_er | That campaign's average ER |
| influencer_tier_breakdown | nano/micro/mid/macro/mega counts as JSON string |
| paid_collab_count | Influencer posts tagged #ad or #sponsored |
| gifted_collab_count | Influencer posts tagged #gifted |
| avg_influencer_er | Average ER on influencer collab posts |
| content_type_breakdown | JSON — count of each content type |
| seasonal_campaigns_run | Comma-separated seasonal activations |
| campaigns_with_offers | Count of campaigns featuring discounts/offers |
| avg_discount_depth_pct | Average discount % across all offer posts |
| total_purchase_intent_comments | All purchase intent comments across all posts |
| mod3_complete | true/false |
| mod3_completed_at | ISO timestamp |

---

### FILE 2 — campaigns_master.csv
One row per detected campaign. Appended on each run.

| Field | Description |
|---|---|
| campaign_id | UUID |
| brand_id | UUID |
| canonical_name | Brand name |
| campaign_name | Inferred name (from primary hashtag) |
| primary_hashtag | Main campaign hashtag e.g. #BrandNameDiwali2024 |
| all_hashtags | All hashtags used in campaign posts (comma-separated) |
| campaign_type | product_launch / seasonal / discount / ugc / collab / awareness / tutorial |
| seasonal_tag | diwali / holi / valentine / null |
| start_date | First brand post with campaign hashtag |
| end_date | Last post with campaign hashtag |
| duration_days | Days between start and end |
| brand_post_count | Brand's own posts in campaign |
| influencer_post_count | Influencer collab posts |
| total_ugc_post_count | Organic user posts under hashtag |
| total_post_count | All posts combined |
| total_reach | Sum of all poster follower counts |
| influencer_total_reach | Sum of influencer follower counts |
| total_likes | Sum of likes across all campaign posts |
| total_comments | Sum of comments across all campaign posts |
| total_engagement | Likes + comments |
| avg_er | Average ER across all campaign posts |
| brand_baseline_er | Brand's average ER outside campaigns |
| er_vs_baseline | Campaign ER minus baseline ER |
| er_lift_pct | Percentage uplift vs baseline |
| best_post_url | URL of highest ER post |
| best_post_type | reel / carousel / image |
| best_post_likes | Likes on best post |
| best_post_comments | Comments on best post |
| best_post_er | ER of best post |
| best_post_creator | 'brand' or influencer handle |
| purchase_intent_count | Comments with purchase signals |
| purchase_intent_posts | Posts that received purchase intent comments |
| secondary_ugc_count | Posts by non-seeded users with campaign hashtag |
| has_offer | true/false |
| offer_type | discount_pct / bogo / bundle / free_shipping |
| discount_depth_pct | Average % discount in offer posts |
| influencer_handles | Comma-separated list of collabs in this campaign |
| collection_date | Date collected |

---

### FILE 3 — posts_log.csv
One row per post (brand + influencer + ugc). Appended on each run.

| Field | Description |
|---|---|
| post_id | UUID |
| brand_id | UUID |
| canonical_name | Brand name |
| campaign_name | Campaign this post belongs to (null if non-campaign) |
| campaign_hashtag | Primary campaign hashtag |
| poster_type | brand / influencer / ugc |
| poster_handle | Instagram handle of poster |
| poster_followers | Follower count of poster |
| post_url | Full Instagram URL |
| post_shortcode | Instagram shortcode |
| post_type | reel / carousel / image |
| posted_at | ISO timestamp |
| caption_snippet | First 200 characters of caption |
| hashtags | Comma-separated hashtags |
| tagged_accounts | Comma-separated tagged accounts |
| likes | Like count |
| comments | Comment count |
| views | View count (reels only) |
| engagement_rate | (likes + comments) / poster_followers × 100 |
| er_vs_poster_avg | This post's ER minus poster's account average ER |
| content_type | product_launch / discount / ugc_repost / founder / tutorial / testimonial / festive / collab / awareness |
| seasonal_tag | diwali / valentine / null |
| has_offer | true/false |
| offer_type | discount_pct / bogo / bundle / free_shipping / null |
| discount_pct | Numeric or null |
| is_paid_collab | true/false |
| collab_type | paid / gifted / unknown / null |
| purchase_intent_count | Count of purchase intent comments on post |
| is_campaign_post | true/false |
| scraped_at | ISO timestamp |

---

### FILE 4 — influencer_log.csv
One row per influencer per brand. Appended on each run.

| Field | Description |
|---|---|
| collab_id | UUID |
| brand_id | UUID |
| canonical_name | Brand name |
| influencer_handle | Instagram handle |
| influencer_name | Display name |
| influencer_followers | Follower count |
| influencer_following | Following count |
| influencer_posts_count | Total posts on their account |
| influencer_tier | nano / micro / mid / macro / mega |
| influencer_account_avg_er | Their baseline ER across all recent posts |
| influencer_category | beauty / fashion / food / wellness / travel / family / lifestyle |
| total_posts_for_brand | Total posts they made for this brand in 365d |
| first_collab_date | Date of first collab post |
| last_collab_date | Date of most recent collab post |
| is_repeat_collaborator | true if posted 2+ times for brand |
| collab_type | paid / gifted / ambassador / unknown |
| campaigns_involved | Comma-separated campaign names |
| total_likes_for_brand | Sum of likes across all their brand posts |
| total_comments_for_brand | Sum of comments across all their brand posts |
| avg_er_on_brand_posts | Average ER on posts made for this brand |
| er_vs_account_avg | avg_er_on_brand_posts minus influencer_account_avg_er |
| er_lift_for_brand | Positive = brand content overperforms their average |
| best_post_url | Their highest ER post for this brand |
| best_post_er | ER of that post |
| total_purchase_intent_comments | Total purchase signals across all their brand posts |
| scraped_at | ISO timestamp |

---

## 10. GOOGLE SHEETS — FOUR TABS

Tab names (exact):
1. `Brand Summary` — mirrors brand_campaign_summary.csv, one row per brand, upsert by brand_id
2. `Campaigns` — mirrors campaigns_master.csv, one row per campaign, append only
3. `Posts Log` — mirrors posts_log.csv, one row per post, append only
4. `Influencer Log` — mirrors influencer_log.csv, one row per influencer per brand, upsert by brand_id + influencer_handle

**Brand Summary upsert pattern:**
```
Google Sheets — getAll rows from Brand Summary tab
Code — find row index where column A = brand_id (returns null if not found)
IF node — row found?
  YES → Google Sheets — update at that row number
  NO  → Google Sheets — append new row
```

---

## 11. ENVIRONMENT VARIABLES

| Variable | Required | Default | Description |
|---|---|---|---|
| `PIPELINE_WEBHOOK_BASE_URL` | ✅ | `http://localhost:5678` | n8n public URL |
| `PIPELINE_OUTPUT_PATH` | ✅ | `/pipeline-output` | Root path for CSV files |
| `APIFY_API_KEY` | ✅ | — | Apify personal API token |
| `APIFY_API_BASE` | ⬜ | `https://api.apify.com/v2` | Apify base URL |
| `APIFY_ACTOR_IG_PROFILE` | ⬜ | `apify/instagram-profile-scraper` | Profile stats actor |
| `APIFY_ACTOR_IG_POSTS` | ⬜ | `apify/instagram-scraper` | Posts and reels actor |
| `APIFY_ACTOR_IG_HASHTAG` | ⬜ | `apify/instagram-hashtag-scraper` | Hashtag posts actor |
| `MOD3_GOOGLE_SHEETS_ID` | ✅ | — | Target Google Spreadsheet ID |
| `MOD3_BATCH_SIZE` | ⬜ | `10` | Brands per orchestrator batch |
| `SLACK_CHANNEL_DISCOVERY` | ⬜ | `#brand-discovery` | Output notifications channel |
| `SLACK_CHANNEL_ALERTS` | ⬜ | `#pipeline-alerts` | Error alerts channel |

---

## 12. BUILD SEQUENCE

```
PHASE 1 — SETUP
1.  get_sdk_reference
2.  get_suggested_nodes — all types listed in section 1
3.  get_node_types — for every type returned
4.  list_credentials — identify Postgres, Apify, Google OAuth, Slack
5.  Run database schema SQL (section 6) — all 4 tables + indexes + pipeline_status update
6.  Create Google Spreadsheet with 4 tabs (Brand Summary / Campaigns / Posts Log / Influencer Log)
    — write header row to each tab using a one-time manual-trigger Code + Sheets append node
    — set MOD3_GOOGLE_SHEETS_ID env var

PHASE 2 — WORKFLOW A (collection)
7.  Build [GLOBAL] Config node
8.  Build [GLOBAL] Error Handler (3 nodes)
9.  Build Unit 3-Orchestrator (trigger + SELECT + guard + batch + mark_started + POST)
10. Build Unit 3A (brand posts) — all nodes in sequence
11. Build Unit 3B (hashtag scraping) — all nodes in sequence
12. Build Unit 3C (influencer profiles) — all nodes in sequence
13. Build Unit 3D (synthesis) — all nodes in sequence
14. validate_workflow (Workflow A)
15. create_workflow_from_code (Workflow A)

PHASE 3 — WORKFLOW B (output)
16. Build Unit 3G — all CSV write nodes + all 4 Google Sheets nodes
17. Wire Brand Summary as upsert (getAll + find + IF + update/append)
18. Wire Campaigns, Posts Log, Influencer Log as simple append
19. validate_workflow (Workflow B)
20. create_workflow_from_code (Workflow B)

PHASE 4 — END-TO-END TEST
21. prepare_test_pin_data — use a real brand from pipeline.brands with mod2_complete=true and ig_handle set
22. test_workflow (Workflow A) with pinned brand
23. Confirm: ig_posts rows exist in Postgres
24. Confirm: ig_detected_campaigns rows exist
25. Confirm: ig_influencer_collabs rows exist
26. Confirm: mod3_complete = true on test brand
27. test_workflow (Workflow B) with same brand data
28. Confirm: all 4 CSV files created at correct path
29. Confirm: all 4 Google Sheets tabs have rows
30. Confirm: Slack message posted with sheet link

PHASE 5 — FINAL REPORT
Output exactly:
- Workflow A ID, Workflow B ID
- Google Sheets ID and 4 tab names confirmed
- Count of Postgres rows created per table during test
- Credentials wired: Postgres, Apify, Google, Slack
- Any env vars using fallback defaults instead of set values
- Any nodes requiring manual credential setup
- Total node count across both workflows
```

---

## 13. TESTING CHECKLIST

- [ ] All 4 Postgres tables created with correct column types
- [ ] pipeline_status on existing brands updated with mod3 keys
- [ ] Google Sheets has 4 tabs with correct header rows
- [ ] Orchestrator zero-guard skips silently when no brands ready
- [ ] Orchestrator only picks brands with `mod2_complete = true` AND `mod3_started = false`
- [ ] Unit 3A Apify call returns posts — confirm at least 10 posts for any P1 brand
- [ ] Date filter correctly excludes posts older than 365 days
- [ ] Hashtag extraction returns campaign hashtags, not generic ones (#reels excluded)
- [ ] Unit 3B hashtag scraper returns posts within the campaign date window
- [ ] Poster type classification correctly separates brand / influencer / ugc
- [ ] Influencer profiles scraped — tier classification is correct for sample handles
- [ ] Campaign metrics aggregation produces non-zero values
- [ ] `er_vs_baseline` is correctly computed (campaign ER minus brand average)
- [ ] `mod3_complete = true` written to pipeline_status after Unit 3D
- [ ] All 4 CSV files created under `/pipeline-output/mod3-instagram-campaigns/`
- [ ] Brand Summary Google Sheet tab has exactly one row per brand (upsert working)
- [ ] Campaigns tab has one row per detected campaign
- [ ] Posts Log tab has one row per post
- [ ] Influencer Log tab has one row per influencer per brand
- [ ] Slack notification posted to #brand-discovery with sheet link after output
- [ ] Error handler correctly catches Apify timeout and continues without stopping

---

## 14. STICKY NOTES — add to canvas

| Note | Color | Content |
|---|---|---|
| Instagram Only | Blue | "This module collects exclusively Instagram-native data. No Meta Ad Library, no Google Ads, no SimilarWeb. All signals from posts, hashtags, and captions only." |
| 365-Day Lookback | Blue | "All collection filtered to now() minus 365 days. Apify scraper uses scrapePostsUntilDate parameter." |
| Entry Gate | Green | "Reads brands WHERE mod2_complete=true AND mod3_started=false AND ig_handle IS NOT NULL." |
| Campaign Detection | Yellow | "Campaigns detected by campaign-specific hashtag clustering. Generic hashtags (#reels, #trending) excluded. Min 2 brand uses = campaign hashtag." |
| Poster Classification | Yellow | "poster_type: brand = matches ig_handle, influencer = has #ad/#gifted/collab markers, ugc = everyone else." |
| CSV + Sheets Both | Green | "CSV files are the primary output. Google Sheets mirrors them for live analysis. Both written per brand." |
| Upsert on Brand Summary | Orange | "Brand Summary tab uses getAll + row-find + IF + update/append. Do NOT use simple append — causes duplicate rows on reruns." |
