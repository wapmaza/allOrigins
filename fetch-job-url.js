const https = require('https');

// Data from the embed page we extracted
const embedId = 'b987fa94-8be4-40d9-9aca-5d3b6e101f0c';
const csrf = '2CFF7MfCqlqeyZrTd1AdZg5FgA0=';

// Construct the URL for the job request
// Try the pattern we saw: /queue/embded/job/...
const urls = [
  `https://webtor.io/queue/embded/job/${embedId}/log`,
  `https://webtor.io/api/start?id=${embedId}`,
  `https://webtor.io/start?id=${embedId}`,
  `https://webtor.io/queue/${embedId}`,
];

function makeRequest(url) {
  return new Promise((resolve, reject) => {
    console.log(`\nTrying: ${url}`);
    
    const headers = {
      'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
      'accept-language': 'en-US,en;q=0.9',
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
      'x-csrf-token': csrf,
      'referer': `https://webtor.io/embed?id=${embedId}&mode=video`
    };

    const options = {
      headers,
      method: 'GET'
    };

    https.get(url, options, (res) => {
      let data = '';

      console.log(`Status: ${res.statusCode}`);
      console.log(`Content-Type: ${res.headers['content-type']}`);

      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        console.log(`Response length: ${data.length} chars`);
        
        if (data.length > 0) {
          console.log('Response (first 1000 chars):');
          console.log(data.substring(0, 1000));
          
          // Look for m3u8 URLs
          const m3u8Matches = data.match(/https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*/g);
          if (m3u8Matches) {
            console.log('\n✓✓✓ M3U8 URLS FOUND ✓✓✓');
            m3u8Matches.forEach(m3u8 => {
              console.log('M3U8:', m3u8);
            });
          }
          
          // Look for job URLs
          const jobMatches = data.match(/https?:\/\/webtor\.io\/queue[^\s"'<>]*/g);
          if (jobMatches) {
            console.log('\n✓✓✓ JOB URLS FOUND ✓✓✓');
            jobMatches.forEach(url => {
              console.log('Job URL:', url);
            });
          }
          
          // Look for data-async-progress-log
          const logMatches = data.match(/data-async-progress-log="([^"]+)"/g);
          if (logMatches) {
            console.log('\n✓✓✓ ASYNC LOG ATTRIBUTES FOUND ✓✓✓');
            logMatches.forEach(match => {
              console.log('Attribute:', match);
            });
          }
        }
        
        resolve();
      });
    }).on('error', reject);
  });
}

(async () => {
  console.log('Embed ID:', embedId);
  console.log('CSRF Token:', csrf);
  console.log('');
  console.log('Trying different API endpoints...');

  for (const url of urls) {
    try {
      await makeRequest(url);
    } catch (err) {
      console.log(`Error: ${err.message}`);
    }
  }
})();
