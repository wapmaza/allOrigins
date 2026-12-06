const puppeteer = require('puppeteer');

// ID from the curl command
const embedId = 'b987fa94-8be4-40d9-9aca-5d3b6e101f0c';

// All headers from the curl command
const headers = {
  'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
  'accept-language': 'en-US,en;q=0.9',
  'dnt': '1',
  'priority': 'u=0, i',
  'referer': 'https://webtor.io/embed/example/basic',
  'sec-ch-ua': '"Chromium";v="134", "Not:A-Brand";v="24", "Google Chrome";v="134"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"Windows"',
  'sec-fetch-dest': 'iframe',
  'sec-fetch-mode': 'navigate',
  'sec-fetch-site': 'same-origin',
  'upgrade-insecure-requests': '1'
};

const url = `https://webtor.io/embed?id=${embedId}&mode=video`;

(async () => {
  const browser = await puppeteer.launch({
    headless: false,  // ← Show browser window to debug
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-blink-features=AutomationControlled'],
  });

  try {
    const page = await browser.newPage();

    // Set user agent
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36');
    
    // Set extra HTTP headers
    await page.setExtraHTTPHeaders(headers);

    // Add stealth measures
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

    console.log('Navigating to embed URL with Puppeteer...');
    console.log('URL:', url);
    console.log('');

    await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });

    console.log('✓ Page loaded');
    console.log('');

    // Wait a bit for any dynamic content
    await new Promise(resolve => setTimeout(resolve, 3000));

    // Get page content
    const pageContent = await page.content();

    console.log('=== PAGE CONTENT ===');
    console.log(pageContent);
    console.log('');

    // Extract CSRF token
    const csrfMatch = pageContent.match(/window\._CSRF\s*=\s*"([^"]+)"/);
    if (csrfMatch) {
      console.log('✓ CSRF Token:', csrfMatch[1]);
    }

    // Extract embed ID
    const idMatch = pageContent.match(/window\._id\s*=\s*"([^"]+)"/);
    if (idMatch) {
      console.log('✓ Embed ID:', idMatch[1]);
    }

    console.log('');

    // Add network monitoring - capture all requests
    const allRequests = [];
    const m3u8Requests = [];
    
    await page.on('response', (response) => {
      const url = response.url();
      const status = response.status();
      allRequests.push({ url, status });
      
      // Log m3u8 requests specifically
      if (url.includes('.m3u8') || url.includes('playlist') || url.includes('stream') || url.includes('/media/')) {
        console.log(`[M3U8 REQUEST] ${status} - ${url}`);
        m3u8Requests.push(url);
      }
    });

    // Set up error/console logging
    const jsErrors = [];
    const jsLogs = [];
    page.on('console', msg => {
      const text = msg.text();
      jsLogs.push(text);
      console.log('[JS_LOG]', text);
      if (msg.type() === 'error') {
        jsErrors.push(text);
      }
    });
    
    // Find and interact with video iframe
    console.log('Looking for video iframe in page DOM...');
    const iframeInfo = await page.evaluate(() => {
      const iframes = document.querySelectorAll('iframe');
      return {
        count: iframes.length,
        iframes: Array.from(iframes).map((iframe, i) => ({
          index: i,
          id: iframe.id,
          class: iframe.className,
          src: iframe.src,
          width: iframe.width,
          height: iframe.height,
          visible: iframe.offsetParent !== null
        }))
      };
    });
    
    console.log(`Found ${iframeInfo.count} iframes:`);
    iframeInfo.iframes.forEach(info => {
      console.log(`  [${info.index}] src=${info.src.substring(0, 60)} visible=${info.visible}`);
    });

    let playClicked = false;
    
    // Try to find visible iframes and click their play buttons
    if (iframeInfo.count > 0) {
      for (let i = 0; i < iframeInfo.iframes.length; i++) {
        const iframeElement = iframeInfo.iframes[i];
        
        // Skip hidden iframes
        if (!iframeElement.visible) {
          console.log(`Skipping hidden iframe [${i}]`);
          continue;
        }
        
        console.log(`Trying to interact with visible iframe [${i}]...`);
        try {
          // Get frame by index
          const frames = await page.frames();
          const frame = frames[i + 1]; // +1 because frames[0] is the main page
          
          if (!frame) {
            console.log(`  Frame ${i + 1} not accessible`);
            continue;
          }
          
          // Try to find play button in iframe
          const playBtn = await frame.$('button[aria-label="Play"]');
          if (playBtn) {
            console.log(`  ✓ Found play button in iframe [${i}]`);
            await playBtn.click();
            console.log(`  ✓ Clicked play button in iframe [${i}]`);
            playClicked = true;
            await new Promise(resolve => setTimeout(resolve, 1000));
            break;
          }
          
          // Try to find and click video element
          const video = await frame.$('video');
          if (video) {
            console.log(`  ✓ Found video in iframe [${i}], clicking it`);
            await video.click();
            console.log(`  ✓ Clicked video in iframe [${i}]`);
            playClicked = true;
            await new Promise(resolve => setTimeout(resolve, 1000));
            break;
          }
        } catch (err) {
          console.log(`  Error accessing iframe [${i}]:`, err.message);
        }
      }
    }
    
    // If no iframe worked, try main page button
    if (!playClicked) {
      console.log('Trying play button on main page...');
      try {
        const mainPlayBtn = await page.$('button[aria-label="Play"]');
        if (mainPlayBtn) {
          await mainPlayBtn.click();
          console.log('✓ Clicked main page play button');
          playClicked = true;
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      } catch (err) {
        console.log('Error clicking main play button:', err.message);
      }
    }

    if (playClicked) {
      // Wait for dynamic content to appear - try 15 seconds
      console.log('');
      console.log('Waiting for dynamic form element (15 seconds)...');
      
      // Check for new iframes appearing
      for (let i = 0; i < 15; i++) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        const newIframes = await page.evaluate(() => {
          const iframes = document.querySelectorAll('iframe');
          return {
            count: iframes.length,
            iframes: Array.from(iframes).map((iframe, i) => ({
              index: i,
              src: iframe.src,
              visible: iframe.offsetParent !== null,
              width: iframe.width,
              height: iframe.height
            }))
          };
        });
        
        // Log any new iframes found
        if (newIframes.count > iframeInfo.count) {
          console.log(`  New iframe appeared! Total: ${newIframes.count}`);
          for (const iframe of newIframes.iframes) {
            if (iframe.visible && iframe.src) {
              console.log(`    Visible iframe: ${iframe.src.substring(0, 60)}`);
            }
          }
        }
        
        // Check for form
        const hasForm = await page.evaluate(() => {
          return document.querySelector('form[data-async-progress-log]') !== null;
        });
        
        if (hasForm) {
          console.log(`  ✓ Form found after ${i + 1} seconds!`);
          break;
        }
      }
      
      try {
        await page.waitForSelector('form[data-async-progress-log]', { timeout: 1000, visible: false });
        console.log('✓✓✓ Form element confirmed in DOM! ✓✓✓');
      } catch (err) {
        console.log('❌ Form element did not appear');
      }

      // Query the DOM directly for the form element
      console.log('');
      console.log('Querying DOM for form elements...');
      const formData = await page.evaluate(() => {
        const form = document.querySelector('form[data-async-progress-log]');
        if (form) {
          const logPath = form.getAttribute('data-async-progress-log');
          return {
            found: true,
            logPath: logPath,
            formClass: form.className,
            formHTML: form.outerHTML.substring(0, 500)
          };
        }
        
        // Also check all elements in the body
        const allElements = document.querySelectorAll('[data-async-progress-log]');
        const allForms = document.querySelectorAll('form');
        
        return {
          found: false,
          totalForms: allForms.length,
          elementsWithLogAttribute: allElements.length,
          bodyHTML: document.body.innerHTML.substring(0, 1000)
        };
      });

      console.log('');
      console.log('Form data from DOM:');
      console.log(JSON.stringify(formData, null, 2));

      if (formData.found) {
        console.log('');
        console.log('✓✓✓ JOB URL FOUND ✓✓✓');
        console.log('Job Path:', formData.logPath);
        console.log('Full URL: https://webtor.io' + formData.logPath);
      } else {
        console.log('');
        console.log('❌ No form element found in DOM after iframe interaction');
      }
      
      // Show network requests
      console.log('');
      console.log('M3U8 Requests found:', m3u8Requests.length);
      m3u8Requests.forEach(url => {
        console.log('  ✓', url);
      });
      
      console.log('');
      console.log('All network requests (first 30):');
      allRequests.slice(0, 30).forEach(req => {
        console.log(`  [${req.status}] ${req.url.substring(0, 100)}`);
      });
    }

  } catch (error) {
    console.error('Error:', error.message);
  } finally {
    await browser.close();
  }
})();
