function testHybridConnection() {
  const started = Date.now();

  try {
    const props = PropertiesService.getScriptProperties();

    const required = [
      'HYBRID_DATABASE_URL',
      'HYBRID_SERVICE_ACCOUNT_EMAIL',
      'HYBRID_SERVICE_ACCOUNT_KEY',
      'HYBRID_ENABLED'
    ];

    const missing = required.filter(
      name => !props.getProperty(name)
    );

    if (missing.length > 0) {
      throw new Error(
        'MISSING_PROPERTIES: ' + missing.join(', ')
      );
    }

    console.log('TEST 1 PASS: Script Properties');

    const url = hybridDatabaseUrl_(
      props.getProperty('HYBRID_DATABASE_URL')
    );

    console.log('TEST 2 PASS: Staging Database URL');

    const token = hybridAccessToken_(props);

    if (!token) {
      throw new Error('TOKEN_MISSING');
    }

    console.log('TEST 3 PASS: OAuth Access Token');

    const response = UrlFetchApp.fetch(
      url + '/hybrid/v11/lobbyRevision.json',
      {
        method: 'get',
        headers: {
          Authorization: 'Bearer ' + token
        },
        muteHttpExceptions: true,
        followRedirects: false
      }
    );

    const status = response.getResponseCode();

    console.log('HTTP STATUS: ' + status);

    if (status !== 200) {
      throw new Error('RTDB_READ_FAILED: ' + status);
    }

    console.log('TEST 4 PASS: Firebase RTDB Read');

    console.log(
      'HYBRID_ENABLED: ' +
      props.getProperty('HYBRID_ENABLED')
    );

    console.log(
      'TOTAL TIME: ' + (Date.now() - started) + ' ms'
    );

    console.log('ALL 4 TESTS PASSED');

  } catch (error) {
    console.error(
      'TEST FAILED: ' + error.message
    );
    throw error;
  }
}
function testHybridWrite() {
  const started = Date.now();
  const props = PropertiesService.getScriptProperties();

  if (props.getProperty('HYBRID_ENABLED') !== 'false') {
    throw new Error('DISABLE_HYBRID_BEFORE_TEST');
  }

  const url = hybridDatabaseUrl_(
    props.getProperty('HYBRID_DATABASE_URL')
  );

  const token = hybridAccessToken_(props);
  const testId = Utilities.getUuid();

  const endpoint =
    url + '/hybrid/v11/connectionTests/' +
    testId + '.json';

  const headers = {
    Authorization: 'Bearer ' + token
  };

  function request(method, data) {
    const options = {
      method: method,
      headers: headers,
      muteHttpExceptions: true,
      followRedirects: false
    };

    if (data !== undefined) {
      options.contentType = 'application/json';
      options.payload = JSON.stringify(data);
    }

    const response = UrlFetchApp.fetch(
      endpoint, options
    );

    const status = response.getResponseCode();

    if (status !== 200 && status !== 204) {
      throw new Error(
        method.toUpperCase() + '_FAILED: ' + status
      );
    }

    return response.getContentText();
  }

  try {
    const writeStarted = Date.now();

    request('put', {
      testId: testId,
      environment: 'staging',
      createdAt: {'.sv': 'timestamp'}
    });

    console.log('TEST 1 PASS: Firebase Write');
    console.log(
      'WRITE TIME: ' +
      (Date.now() - writeStarted) + ' ms'
    );

    const readStarted = Date.now();
    const result = JSON.parse(request('get'));

    if (!result || result.testId !== testId) {
      throw new Error('DATA_MISMATCH');
    }

    console.log('TEST 2 PASS: Read Back');
    console.log(
      'READ TIME: ' +
      (Date.now() - readStarted) + ' ms'
    );

    if (typeof result.createdAt !== 'number') {
      throw new Error('INVALID_SERVER_TIMESTAMP');
    }

    console.log('TEST 3 PASS: Server Timestamp');

  } finally {
    request('delete');

    const remaining = JSON.parse(request('get'));

    if (remaining !== null) {
      throw new Error('CLEANUP_FAILED');
    }

    console.log('TEST 4 PASS: Cleanup');
  }

  console.log(
    'TOTAL TIME: ' + (Date.now() - started) + ' ms'
  );

  console.log('ALL 4 WRITE TESTS PASSED');
}
function testHybridSignal() {
  const props = PropertiesService.getScriptProperties();

  if (props.getProperty('HYBRID_ENABLED') !== 'true') {
    throw new Error('HYBRID_NOT_ENABLED');
  }

  console.log('TEST 1 PASS: Hybrid Enabled');

  const started = Date.now();
  const result = hybridPublishLobbySignal_();

  if (result !== true) {
    throw new Error('SIGNAL_PUBLISH_FAILED');
  }

  console.log('TEST 2 PASS: Signal Published');
  console.log('TOTAL TIME: ' + (Date.now() - started) + ' ms');
  console.log('ALL SIGNAL TESTS PASSED');
}