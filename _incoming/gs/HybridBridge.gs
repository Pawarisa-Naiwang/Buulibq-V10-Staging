// Spark-only bridge. Server credentials stay in Script Properties.
function hybridDatabaseUrl_(raw) {
  const url = String(raw || '').replace(/\/$/, '');
  if (!/^https:\/\/buu-library-quest-staging(?:-[a-z0-9]+)*\.(?:firebaseio\.com|[a-z0-9-]+\.firebasedatabase\.app)$/.test(url)) throw new Error('INVALID_STAGING_DATABASE_URL');
  return url;
}

function hybridBase64_(value) {
  return Utilities.base64EncodeWebSafe(value).replace(/=+$/, '');
}

function hybridAccessToken_(props) {
  const email = props.getProperty('HYBRID_SERVICE_ACCOUNT_EMAIL');
  const key = props.getProperty('HYBRID_SERVICE_ACCOUNT_KEY');

  if (!email || !key || !/@buu-library-quest-staging\.iam\.gserviceaccount\.com$/.test(email)) throw new Error('INVALID_STAGING_CREDENTIALS');

  const cacheKey = 'HYBRID_OAUTH_' + contentHash_(email + key);
  const cached = getCachedData(cacheKey);

  if (cached && typeof cached === 'string') return cached;

  const now = Math.floor(Date.now()/1000);

  const head = hybridBase64_(JSON.stringify({
    alg:'RS256',
    typ:'JWT'
  }));

  const body = hybridBase64_(JSON.stringify({
    iss:email,
    scope:'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email',
    aud:'https://oauth2.googleapis.com/token',
    iat:now,
    exp:now+3600
  }));

  const unsigned = head+'.'+body;

  const jwt = unsigned+'.'+hybridBase64_(
    Utilities.computeRsaSha256Signature(
      unsigned,
      key.replace(/\\n/g,'\n')
    )
  );

  const response = UrlFetchApp.fetch(
    'https://oauth2.googleapis.com/token',
    {
      method:'post',
      payload:{
        grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion:jwt
      },
      muteHttpExceptions:true,
      followRedirects:false
    }
  );

  if(response.getResponseCode()!==200)
    throw new Error('OAUTH_FAILED');

  const data=JSON.parse(response.getContentText());

  if(!data.access_token)
    throw new Error('OAUTH_TOKEN_MISSING');

  if(Number(data.expires_in)>120)
    setCachedData(
      cacheKey,
      data.access_token,
      Math.min(3000,Number(data.expires_in)-120)
    );

  return data.access_token;
}

function hybridPublishLobbySignal_() {
  try { CacheService.getScriptCache().put("LOBBY_GEN", String(Date.now()), 21600); } catch (e) {}
  try {
    const props=PropertiesService.getScriptProperties();

    if(props.getProperty('HYBRID_ENABLED')!=='true')
      return false;

    const url=hybridDatabaseUrl_(
      props.getProperty('HYBRID_DATABASE_URL')
    );

    const token=hybridAccessToken_(props);

    const response=UrlFetchApp.fetch(
      url+'/hybrid/v11/lobbyRevision.json',
      {
        method:'put',
        headers:{
          Authorization:'Bearer '+token
        },
        contentType:'application/json',
        payload:JSON.stringify({
          revision:Utilities.getUuid(),
          updatedAt:{'.sv':'timestamp'}
        }),
        muteHttpExceptions:true,
        followRedirects:false
      }
    );

    if(response.getResponseCode()!==200)
      throw new Error('RTDB_WRITE_FAILED');

    return true;

  } catch(e) {
    console.warn(
      'Hybrid signal unavailable; polling remains active'
    );
    return false;
  }
}