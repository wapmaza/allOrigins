const { Builder, By } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');

const url = 'https://webtor.io/embed/example/basic';

(async () => {
  let driver;
  
  try {
    const options = new chrome.Options();
    options.addArguments('--headless=new');
    options.addArguments('--no-sandbox');
    options.addArguments('--disable-setuid-sandbox');
    options.addArguments('--disable-blink-features=AutomationControlled');
    options.setChromeBinaryPath('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
    
    driver = await new Builder()
      .forBrowser('chrome')
      .setChromeOptions(options)
      .build();

    console.log('Navigating to:', url);

    // Enable CDP (Chrome DevTools Protocol) for network monitoring
    const cdpConnection = await driver.executeScript('return window');
    
    // Navigate
    await driver.get(url);
    await new Promise(resolve => setTimeout(resolve, 3000));

    console.log('Page loaded. Looking for player...\n');
    
    // Set up network request capture via CDP
    const networkRequests = [];
    
    // Override fetch to capture requests
    await driver.executeScript(`
      window.__networkRequests = [];
      window.__originalFetch = window.fetch;
      
      window.fetch = function(...args) {
        const url = args[0];
        window.__networkRequests.push({
          url: url,
          method: args[1]?.method || 'GET',
          timestamp: new Date().toISOString()
        });
        console.log('[FETCH]', url);
        return window.__originalFetch.apply(this, args);
      };
      
      // Also capture XMLHttpRequest
      const originalOpen = window.XMLHttpRequest.prototype.open;
      window.XMLHttpRequest.prototype.open = function(method, url) {
        window.__networkRequests.push({
          url: url,
          method: method,
          timestamp: new Date().toISOString()
        });
        console.log('[XHR]', method, url);
        return originalOpen.apply(this, arguments);
      };
    `);

    // Find and click player/play button
    console.log('Searching for video iframe or player element...');
    
    const selectors = [
      'iframe[src*="webtor"]',
      'iframe[title*="video"]',
      'iframe[title*="player"]',
      'iframe',
      'button[aria-label="Play"]',
      'button[title="Play"]',
      'button.play',
      'video'
    ];

    let clicked = false;
    
    for (const selector of selectors) {
      try {
        const elements = await driver.findElements(By.css(selector));
        if (elements.length > 0 && !clicked) {
          console.log(`Found element with selector: ${selector}`);
          
          // If it's an iframe, we need to interact differently
          if (selector.includes('iframe')) {
            console.log('Clicking on iframe...');
            await elements[0].click();
            console.log('✓ Clicked iframe!\n');
          } else {
            await elements[0].click();
            console.log('✓ Clicked!\n');
          }
          clicked = true;
          break;
        }
      } catch (err) {
        // Ignore
      }
    }

    if (!clicked) {
      console.log('Could not find playable element');
    }

    // Wait for network requests - longer wait for job creation in headless
    console.log('Waiting 10 seconds for form to appear...\n');
    await new Promise(resolve => setTimeout(resolve, 10000));

    // Check for form element in DOM
    console.log('=== CHECKING DOM FOR FORM ELEMENT ===\n');
    
    const formInfo = await driver.executeScript(`
      const form = document.querySelector('form[data-async-progress-log]');
      if (form) {
        return {
          found: true,
          logPath: form.getAttribute('data-async-progress-log'),
          formClass: form.className,
          formId: form.id
        };
      }
      
      // Check all iframes and their documents
      const allForms = [];
      const iframes = document.querySelectorAll('iframe');
      for (let iframe of iframes) {
        try {
          const doc = iframe.contentDocument || iframe.contentWindow.document;
          if (doc) {
            const forms = doc.querySelectorAll('form[data-async-progress-log]');
            if (forms.length > 0) {
              allForms.push({
                frameIndex: Array.from(iframes).indexOf(iframe),
                logPath: forms[0].getAttribute('data-async-progress-log')
              });
            }
          }
        } catch (e) {
          // Can't access iframe
        }
      }
      
      if (allForms.length > 0) {
        return {
          found: true,
          location: 'iframe',
          forms: allForms
        };
      }
      
      return { found: false };
    `);
    
    console.log(JSON.stringify(formInfo, null, 2));
    
    if (formInfo.found) {
      if (formInfo.forms) {
        formInfo.forms.forEach(form => {
          console.log(`\n✓ Found in iframe: ${form.logPath}`);
          console.log(`Full URL: https://webtor.io${form.logPath}`);
        });
        
        // Fetch the job URL to get m3u8 streaming URLs
        const jobUrl = `https://webtor.io${formInfo.forms[0].logPath}`;
        console.log(`\nFetching job URL: ${jobUrl}`);
        
        try {
          const response = await driver.executeScript(`
            return fetch('${jobUrl}', {
              headers: {
                'Accept': 'application/json',
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
              }
            }).then(r => r.text());
          `);
          
        //   console.log('\n=== JOB RESPONSE ===');
        //   console.log(response.substring(0, 3000));
          
          // Parse SSE events and look for m3u8 URLs in JSON data
          const lines = response.split('\n');
          let m3u8Urls = [];
          
          for (const line of lines) {
            if (line.startsWith('data:')) {
              try {
                const jsonStr = line.substring(5);
                const data = JSON.parse(jsonStr);
                
                // Check if message contains URL
                if (data.message && (data.message.includes('http') || data.message.includes('m3u8'))) {
                  const urlMatches = data.message.match(/https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*/g);
                  if (urlMatches) {
                    m3u8Urls = m3u8Urls.concat(urlMatches);
                  }
                }
                
                // Check body field
                if (data.body && data.body.includes('m3u8')) {
                  const urlMatches = data.body.match(/https?:\/\/[^\s"'<>\\\\]+\.m3u8[^\s"'<>\\\\]*/g);
                  if (urlMatches) {
                    m3u8Urls = m3u8Urls.concat(urlMatches);
                  }
                }
              } catch (e) {
                // Not JSON, skip
              }
            }
          }
          
          if (m3u8Urls.length > 0) {
            console.log('\n✓✓✓ M3U8 URLS FOUND ✓✓✓\n');
            // Remove duplicates
            const unique = [...new Set(m3u8Urls)];
            unique.forEach(url => {
              // Decode HTML entities
              let decodedUrl = url
                .replace(/\\u0026amp;/g, '&')
                .replace(/\\u0026/g, '&')
                .replace(/&amp;/g, '&')
                .replace(/\\u003c/g, '<')
                .replace(/\\u003e/g, '>');
              
              console.log(decodedUrl);
            });
          } else {
            console.log('\n❌ No m3u8 URLs found in response');
            
            // Try more aggressive regex
            const allUrls = response.match(/https?:\/\/[^\s\\"'<>]+/g) || [];
            const m3u8s = allUrls.filter(u => u.includes('.m3u8'));
            if (m3u8s.length > 0) {
              console.log('\nFound m3u8 URLs (raw):');
              m3u8s.forEach(url => console.log(url));
            }
          }
        } catch (err) {
          console.log('Error fetching job URL:', err);
        }
      } else {
        console.log(`\n✓ Found in main document: ${formInfo.logPath}`);
        console.log(`Full URL: https://webtor.io${formInfo.logPath}`);
      }
    } else {
      console.log('\n❌ Form element not found');
      
      // Show all network requests captured
      console.log('\n=== ALL NETWORK REQUESTS ===\n');
      const requests = await driver.executeScript('return window.__networkRequests || []');
      requests.forEach(req => {
        console.log(`${req.method.padEnd(6)} ${req.url}`);
      });
    }

  } catch (error) {
    console.error('Error:', error.message);
  } finally {
    if (driver) {
      await driver.quit();
    }
  }
})();
