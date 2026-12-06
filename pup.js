const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({
    headless: true,
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-blink-features=AutomationControlled'],
  });

  try {
    const page = await browser.newPage();

    // Set realistic user agent and headers to bypass Cloudflare
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    
    await page.setExtraHTTPHeaders({
      'Accept-Language': 'en-US,en;q=0.9',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Referer': 'https://webtor.io/',
    });

    // Add stealth measures to avoid Cloudflare detection
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, 'webdriver', {
        get: () => false,
      });
      Object.defineProperty(navigator, 'plugins', {
        get: () => [1, 2, 3, 4, 5],
      });
      Object.defineProperty(navigator, 'languages', {
        get: () => ['en-US', 'en'],
      });
    });

    // Set up request interception to capture network requests
    const capturedRequests = [];
    const cdpSession = await page.target().createCDPSession();
    
    // Enable network monitoring
    await cdpSession.send('Network.enable');
    
    // Listen for network events via CDP
    cdpSession.on('Network.responseReceived', (event) => {
      const { response } = event;
      const url = response.url;
      const status = response.status;
      
      console.log(`[CDP] ${status} - ${url}`);
      capturedRequests.push({ url, status });
      
      // Log queue/job URLs
      if (url.includes('/queue/') || url.includes('/job/')) {
        console.log('\n>>> QUEUE/JOB URL FOUND <<<');
        console.log('URL:', url);
      }
      
      // Log m3u8 requests
      if (url.includes('.m3u8')) {
        console.log('\n✓✓✓ M3U8 REQUEST FOUND ✓✓✓');
        console.log('URL:', url);
      }
    });
    
    await page.on('response', async (response) => {
      const url = response.url();
      const status = response.status();
      
      // Log m3u8 requests (high priority)
      if (url.includes('.m3u8') || url.includes('playlist')) {
        console.log('\n✓✓✓ M3U8 REQUEST FOUND ✓✓✓');
        console.log('URL:', url);
        console.log('Status:', status);
        
        try {
          const text = await response.text();
          console.log('Content preview:', text.substring(0, 500));
        } catch (e) {
          // ignore
        }
      }
      
      // Log queue/job URLs
      if (url.includes('/queue/') || url.includes('/job/')) {
        console.log('\n>>> QUEUE/JOB URL FOUND <<<');
        console.log('URL:', url);
        console.log('Status:', status);
        
        try {
          const text = await response.text();
          console.log('Response preview:', text.substring(0, 500));
          
          const m3u8Match = text.match(/https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*/g);
          if (m3u8Match) {
            console.log('✓✓✓ M3U8 URL FOUND IN RESPONSE ✓✓✓');
            m3u8Match.forEach(m3u8 => console.log('M3U8:', m3u8));
          }
        } catch (e) {
          console.log('Could not read response');
        }
      }
    });

    console.log('Navigating to webtor.io embed page...');
    await page.goto('https://webtor.io/embed/example/basic', {
      waitUntil: 'networkidle0',
      timeout: 60000,
    });

    // Wait extra time for JavaScript to render
    console.log('Waiting for page to fully render...');
    await new Promise(resolve => setTimeout(resolve, 5000));

    console.log('Page loaded. Looking for video player...');
    
    // Get and log the HTML content
    const html = await page.content();
    console.log('\n=== PAGE HTML ===');
    console.log(html.substring(0, 1500));
    console.log('\n=== END HTML ===\n');
    
    // Wait for and click the play button or find video src
    try {
      // Check for iframes
      const iframes = await page.$$('iframe');
      console.log('\nFound', iframes.length, 'iframes on page');
      
      if (iframes.length > 0) {
        console.log('Attempting to interact with iframe content and monitor streaming...');
        
        // Get iframe content FRAME
        const iframeElement = iframes[0];
        const frame = await iframeElement.contentFrame();
        
        if (frame) {
          console.log('Successfully accessed iframe frame content');
          
          // Set up response listener on the FRAME itself
          frame.on('response', async (response) => {
            const url = response.url();
            const status = response.status();
            
            // Log m3u8 requests (video streaming)
            if (url.includes('.m3u8') || url.includes('playlist') || url.includes('stream')) {
              console.log('\n✓✓✓ VIDEO STREAM FOUND ✓✓✓');
              console.log('URL:', url);
              console.log('Status:', status);
              capturedRequests.push({ url, status });
              
              try {
                const text = await response.text();
                console.log('Content (first 500 chars):', text.substring(0, 500));
              } catch (e) {
                console.log('Could not read response');
              }
            }
            
            // Log job/queue URLs
            if (url.includes('/queue/') || url.includes('/job/')) {
              console.log('\n>>> JOB/QUEUE URL FOUND <<<');
              console.log('URL:', url);
              capturedRequests.push({ url, status });
            }
            
            // Log blob URLs (video data)
            if (url.startsWith('blob:')) {
              console.log('[BLOB]', url);
            }
          });
          
          // Check for Cloudflare challenge and wait for real content
          console.log('Checking iframe content...');
          try {
            const iframeHtml = await frame.content();
            if (iframeHtml.includes('Just a moment') || iframeHtml.includes('Cloudflare')) {
              console.log('⚠️  Iframe showing Cloudflare challenge, waiting for real content...');
              
              // Wait up to 30 seconds for real content to load
              for (let i = 0; i < 30; i++) {
                await new Promise(resolve => setTimeout(resolve, 1000));
                try {
                  const checkHtml = await frame.content();
                  if (!checkHtml.includes('Just a moment') && !checkHtml.includes('cf_clearance')) {
                    console.log('✓ Real iframe content loaded after', (i+1), 'seconds');
                    break;
                  }
                } catch (e) {
                  // Ignore during polling
                }
              }
            }
            console.log('Iframe HTML preview (first 800 chars):');
            console.log(iframeHtml.substring(0, 800));
          } catch (e) {
            console.log('Could not check iframe HTML:', e.message);
          }
          
          // Additional wait for all elements to render
          await new Promise(resolve => setTimeout(resolve, 2000));
          
          // Look for play button inside iframe - try multiple selectors
          console.log('\nLooking for play button in iframe...');
          const playButton = await frame.$('button[aria-label*="Play"]') ||
                            await frame.$('[aria-label*="Play"]') ||
                            await frame.$('.plyr__controls button') ||
                            await frame.$('[class*="play"]') ||
                            await frame.$('button');
          
          if (playButton) {
            console.log('✓ Found play button! Clicking...');
            
            // Click the play button
            await playButton.click();
            console.log('Play button clicked! Waiting for form element to appear...');
            
            // Wait for the form element with data-async-progress-log to appear
            let jobUrl = null;
            try {
              // Use waitForFunction to wait for the form element
              await frame.waitForFunction(
                () => document.querySelector('form[data-async-progress-log]'),
                { timeout: 30000 }
              );
              
              console.log('✓ Form element detected!');
              
              // Extract the job URL from the attribute
              jobUrl = await frame.$eval('form[data-async-progress-log]', el => {
                return el.getAttribute('data-async-progress-log');
              });
              
              console.log('\n✓✓✓ JOB URL EXTRACTED FROM DOM ✓✓✓');
              console.log('Job URL path:', jobUrl);
              
              if (jobUrl) {
                // Convert to full URL
                const fullJobUrl = 'https://webtor.io' + jobUrl;
                console.log('Full URL:', fullJobUrl);
                
                capturedRequests.push({ url: fullJobUrl, status: 200 });
                
                // Fetch the job URL to get m3u8
                console.log('\nFetching job URL to get m3u8...');
                try {
                  const jobResponse = await page.evaluate((url) => {
                    return fetch(url).then(r => r.text());
                  }, fullJobUrl);
                  
                  console.log('\n✓✓✓ JOB RESPONSE RECEIVED ✓✓✓');
                  console.log('Response length:', jobResponse.length, 'chars');
                  console.log('Response (first 1500 chars):');
                  console.log(jobResponse.substring(0, 1500));
                  
                  // Look for m3u8 URL in response
                  const m3u8Matches = jobResponse.match(/https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*/g);
                  if (m3u8Matches) {
                    console.log('\n✓✓✓ M3U8 URLS FOUND ✓✓✓');
                    m3u8Matches.forEach(m3u8 => {
                      console.log('M3U8:', m3u8);
                      capturedRequests.push({ url: m3u8, status: 200 });
                    });
                  } else {
                    console.log('No m3u8 URLs found in job response');
                    
                    // Try to find any URL patterns
                    const allUrls = jobResponse.match(/https?:\/\/[^\s"'<>]+/g);
                    if (allUrls) {
                      console.log('Found URLs in response (first 10):');
                      allUrls.slice(0, 10).forEach(url => console.log('  ', url));
                    }
                  }
                } catch (e) {
                  console.log('Error fetching job URL:', e.message);
                }
              }
            } catch (e) {
              console.log('Error waiting for form element or extracting job URL:', e.message);
              console.log('Waiting 5 more seconds before retry...');
              await new Promise(resolve => setTimeout(resolve, 5000));
              
              try {
                jobUrl = await frame.$eval('form[data-async-progress-log]', el => {
                  return el.getAttribute('data-async-progress-log');
                });
                
                if (jobUrl) {
                  console.log('\n✓✓✓ JOB URL FOUND ON RETRY ✓✓✓');
                  console.log('Job URL path:', jobUrl);
                }
              } catch (retryError) {
                console.log('Retry failed:', retryError.message);
              }
            }
          } else {
            console.log('⚠️  No play button found');
            
            // Debug: Check what's actually in the iframe
            try {
              const currentHtml = await frame.content();
              if (currentHtml.includes('Just a moment')) {
                console.log('ERROR: Iframe is still showing Cloudflare challenge page');
                console.log('The iframe did not load the actual video player content.');
              } else if (currentHtml.includes('DOCTYPE')) {
                console.log('Iframe has HTML content');
                console.log('First 600 chars:', currentHtml.substring(0, 600));
              }
            } catch (e) {
              console.log('Could not get current iframe HTML');
            }
            
            // List all buttons in iframe
            const allButtons = await frame.$$('button');
            console.log(`Found ${allButtons.length} buttons in iframe`);
            
            // Try to get button text
            try {
              const buttonTexts = await frame.$$eval('button', buttons => 
                buttons.map(b => b.textContent || b.getAttribute('aria-label') || b.className)
              );
              console.log('Button info:', buttonTexts);
            } catch (e) {
              console.log('Could not get button info');
            }
          }
        } else {
          console.log('Could not access iframe content frame');
        }
      }
    } catch (error) {
      console.error('Error interacting with iframe:', error.message);
    }

    console.log('\nDone. Check console output above for m3u8 URLs.');
    
    // Print all captured requests
    console.log('\n=== ALL CAPTURED REQUESTS ===');
    capturedRequests.forEach((req, idx) => {
      console.log(`${idx + 1}. ${req.status} - ${req.url}`);
    });
    console.log('=== END REQUESTS ===\n');
    
    // Look for job URLs and try to fetch them
    console.log('\n=== TRYING TO FETCH JOB URLs ===');
    const jobUrls = capturedRequests
      .filter(req => req.url.includes('/queue/') || req.url.includes('/job/'))
      .map(req => req.url);
    
    for (const jobUrl of jobUrls) {
      try {
        console.log(`\nFetching: ${jobUrl}`);
        const response = await page.evaluate((url) => {
          return fetch(url).then(r => r.text());
        }, jobUrl);
        
        console.log('Response:', response.substring(0, 500));
        
        // Look for m3u8 URL in response
        const m3u8Match = response.match(/https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*/g);
        if (m3u8Match) {
          console.log('\n✓✓✓ M3U8 URLs FOUND ✓✓✓');
          m3u8Match.forEach(m3u8 => console.log('M3U8:', m3u8));
        }
      } catch (e) {
        console.log('Error fetching job URL:', e.message);
      }
    }
    console.log('=== END JOB FETCH ===\n');
    
  } catch (error) {
    console.error('Error:', error);
  } finally {
    // Keep browser open for 5 seconds after script completes
    await new Promise(r => setTimeout(r, 5000));
    await browser.close();
  }
})();
