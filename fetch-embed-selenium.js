const { Builder, By, until } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');

const url = 'https://webtor.io/embed/example/basic';

(async () => {
  let driver;
  
  try {
    // Create Chrome options with stealth measures
    const options = new chrome.Options();
    options.addArguments('--no-sandbox');
    options.addArguments('--disable-setuid-sandbox');
    options.addArguments('--disable-blink-features=AutomationControlled');
    options.addArguments('--disable-dev-shm-usage');
    
    // Use system Chrome
    options.setChromeBinaryPath('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
    
    // Set user agent
    options.addArguments('--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36');
    
    // Build the driver without service builder - let it auto-discover chromedriver
    driver = await new Builder()
      .forBrowser('chrome')
      .setChromeOptions(options)
      .build();

    console.log('Navigating to embed URL...');
    console.log('URL:', url);
    console.log('');

    // Navigate to page
    await driver.get(url);
    
    // Add stealth JavaScript measures
    await driver.executeScript(`
      Object.defineProperty(navigator, 'webdriver', {
        get: () => false,
      });
      Object.defineProperty(navigator, 'plugins', {
        get: () => [1, 2, 3, 4, 5],
      });
      Object.defineProperty(navigator, 'languages', {
        get: () => ['en-US', 'en'],
      });
    `);
    
    // Wait for page to load - try multiple selectors
    console.log('Waiting for page elements...');
    try {
      await driver.wait(until.elementLocated(By.css('button[aria-label="Play"]')), 5000);
      console.log('✓ Page loaded with play button');
    } catch (err) {
      console.log('Play button not found, checking other elements...');
      
      // Show what's on the page
      const buttons = await driver.findElements(By.css('button'));
      console.log(`Found ${buttons.length} buttons on page`);
      
      for (let i = 0; i < Math.min(buttons.length, 5); i++) {
        const text = await buttons[i].getText();
        const ariaLabel = await buttons[i].getAttribute('aria-label');
        console.log(`  Button ${i}: text="${text}" aria-label="${ariaLabel}"`);
      }
      
      // Check for iframes
      const iframes = await driver.findElements(By.css('iframe'));
      console.log(`Found ${iframes.length} iframes`);
      
      // Show page title
      const title = await driver.getTitle();
      console.log(`Page title: ${title}`);
      
      // Show body content snippet
      const bodyHTML = await driver.executeScript('return document.body.innerHTML.substring(0, 500)');
      console.log('Body HTML (first 500 chars):');
      console.log(bodyHTML);
    }
    
    await new Promise(resolve => setTimeout(resolve, 2000));

    // Get page content
    const pageContent = await driver.executeScript('return document.documentElement.innerHTML');
    
    console.log('=== PAGE CONTENT ===');
    console.log(pageContent.substring(0, 500));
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

    // Monitor network requests and DOM changes
    const allRequests = [];
    const m3u8Requests = [];
    
    // Set up logging for network requests
    const logs = await driver.executeScript(`
      const allRequests = [];
      
      // Override fetch to log requests
      const originalFetch = window.fetch;
      window.fetch = function(...args) {
        const url = args[0];
        allRequests.push({ url, method: 'fetch' });
        return originalFetch.apply(this, args);
      };
      
      // Log XMLHttpRequest
      const originalXHR = window.XMLHttpRequest.prototype.open;
      window.XMLHttpRequest.prototype.open = function(method, url) {
        allRequests.push({ url, method });
        return originalXHR.apply(this, arguments);
      };
      
      return allRequests;
    `);

    console.log('Clicking play button...');
    const playButton = await driver.findElement(By.css('button[aria-label="Play"]'));
    await playButton.click();
    console.log('✓ Play button clicked');
    console.log('');

    // Wait for form element to appear
    console.log('Waiting for form element (15 seconds)...');
    try {
      const formElement = await driver.wait(
        until.elementLocated(By.css('form[data-async-progress-log]')),
        15000
      );
      console.log('✓✓✓ Form element appeared! ✓✓✓');
      
      // Get the log URL from the form
      const logUrl = await formElement.getAttribute('data-async-progress-log');
      console.log('');
      console.log('✓✓✓ JOB URL FOUND ✓✓✓');
      console.log('Job Path:', logUrl);
      console.log('Full URL: https://webtor.io' + logUrl);
      
    } catch (err) {
      console.log('❌ Form element did not appear after 15 seconds');
      
      // Show what's in the DOM
      const bodyContent = await driver.executeScript('return document.body.innerHTML');
      console.log('');
      console.log('Current DOM body (first 1000 chars):');
      console.log(bodyContent.substring(0, 1000));
      console.log('');
      
      // Check for all forms
      const formsCount = await driver.executeScript('return document.querySelectorAll("form").length');
      console.log('Total forms in DOM:', formsCount);
      
      const elementsWithLog = await driver.executeScript('return document.querySelectorAll("[data-async-progress-log]").length');
      console.log('Elements with data-async-progress-log:', elementsWithLog);
    }

    // Get all network requests
    const allReqs = await driver.executeScript('return window.__allRequests || []');
    console.log('');
    console.log('Network requests captured:', allReqs.length);
    
    // Look for m3u8 URLs
    const m3u8Urls = allReqs.filter(req => 
      req.url.includes('.m3u8') || req.url.includes('playlist') || req.url.includes('stream')
    );
    
    console.log('M3U8 requests found:', m3u8Urls.length);
    m3u8Urls.forEach(req => {
      console.log('  ✓', req.url);
    });

  } catch (error) {
    console.error('Error:', error.message);
  } finally {
    if (driver) {
      await driver.quit();
    }
  }
})();
