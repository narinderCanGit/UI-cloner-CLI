import "dotenv/config";
import { OpenAI } from "openai";
import axios from "axios";
import * as cheerio from "cheerio";
import puppeteer from "puppeteer";
import fs from "fs/promises";
import path from "path";

async function fetchWebpageContent(url = "") {
  let browser;
  try {
    console.log(`🌐 Launching browser to fetch: ${url}`);

    // Launch Puppeteer browser
    browser = await puppeteer.launch({
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-accelerated-2d-canvas",
        "--no-first-run",
        "--no-zygote",
        "--disable-gpu",
      ],
    });

    const page = await browser.newPage();

    // Set user agent
    await page.setUserAgent(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36"
    );

    // Set viewport
    await page.setViewport({ width: 1920, height: 1080 });

    console.log(`📄 Navigating to: ${url}`);

    // Navigate to the page and wait for network to be idle
    await page.goto(url, {
      waitUntil: "networkidle2",
      timeout: 30000,
    });

    console.log(`⏳ Waiting for page to fully load...`);

    // Wait a bit more for any dynamic content to load
    await new Promise((resolve) => setTimeout(resolve, 3000));

    // Get the fully rendered HTML
    const htmlContent = await page.content();

    // Use Cheerio to parse the rendered HTML
    const $ = cheerio.load(htmlContent);

    // Extract title
    const title = $("title").text() || "Cloned Website";

    // Extract all styles (inline and external)
    const inlineStyles = $("style")
      .map((i, el) => $(el).html())
      .get()
      .join("\n");

    const externalStylesheets = $('link[rel="stylesheet"]')
      .map((i, el) => {
        const href = $(el).attr("href");
        if (!href) return null;

        // Handle relative URLs
        if (href.startsWith("//")) {
          return "https:" + href;
        } else if (href.startsWith("/")) {
          return url + href;
        } else if (href.startsWith("http")) {
          return href;
        } else {
          return url + "/" + href;
        }
      })
      .get()
      .filter(Boolean);

    // Clean and extract body content
    let bodyContent = $("body").html() || "";

    // Remove script tags for security and cleaner output
    $("script").remove();
    $("noscript").remove();

    // Get clean body content after script removal
    bodyContent = $("body").html() || "";

    // Clean the body content to avoid JSON parsing issues
    bodyContent = bodyContent
      .replace(/[\u0000-\u001F\u007F-\u009F]/g, "") // Remove control characters
      .replace(/\\/g, "\\\\") // Escape backslashes
      .replace(/"/g, '\\"') // Escape quotes
      .substring(0, 50000); // Limit size to prevent issues

    console.log(`📄 Body content length: ${bodyContent.length} characters`);

    // Extract important structural elements separately for better organization
    const header = $("header, .header, nav, .nav").first().html() || "";
    const main = $("main, .main, .content, section").first().html() || "";
    const footer = $("footer, .footer").first().html() || "";

    // Extract meta tags
    const metaTags = $("meta")
      .map((i, el) => $.html(el))
      .get()
      .slice(0, 10); // Limit meta tags

    // Extract viewport and charset
    const charset = $("meta[charset]").attr("charset") || "UTF-8";
    const viewport =
      $('meta[name="viewport"]').attr("content") ||
      "width=device-width, initial-scale=1.0";

    console.log(`✅ Successfully scraped: ${title}`);

    const result = {
      title,
      bodyContent,
      inlineStyles: inlineStyles.substring(0, 10000), // Limit inline styles
      externalStylesheets: externalStylesheets.slice(0, 10), // Limit stylesheets
      metaTags,
      header: header.substring(0, 5000), // Limit header size
      main: main.substring(0, 10000), // Limit main content size
      footer: footer.substring(0, 2000), // Limit footer size
      charset,
      viewport,
      url,
    };

    // Save full data to temporary file for large content
    const tempDataFile = "./temp_website_data.json";
    await fs.writeFile(tempDataFile, JSON.stringify(result, null, 2));
    console.log(`💾 Full data saved to: ${tempDataFile}`);

    // Return a reference instead of the full data for large content
    const dataSize = JSON.stringify(result).length;
    if (dataSize > 8000) {
      return JSON.stringify({
        dataRef: tempDataFile,
        title: result.title,
        url: result.url,
        size: dataSize,
        summary: `Large dataset (${dataSize} chars) saved to ${tempDataFile}`,
      });
    }

    return JSON.stringify(result);
  } catch (error) {
    console.log(`❌ Error fetching webpage: ${error.message}`);
    return `Error fetching webpage: ${error.message}`;
  } finally {
    if (browser) {
      await browser.close();
      console.log(`🔒 Browser closed`);
    }
  }
}

async function analyzeUIStructure(htmlContent = "") {
  try {
    const $ = cheerio.load(htmlContent);

    // Analyze layout structure
    const layoutInfo = {
      hasHeader: $("header, .header, #header").length > 0,
      hasNavigation: $("nav, .nav, .navigation").length > 0,
      hasFooter: $("footer, .footer, #footer").length > 0,
      hasSidebar: $("aside, .sidebar, .side-nav").length > 0,
      mainContentSections: $("main, .main, .content, section").length,
      totalDivs: $("div").length,
      totalImages: $("img").length,
      totalLinks: $("a").length,
      totalButtons: $('button, input[type="button"], input[type="submit"]')
        .length,
      formElements: $("form, input, textarea, select").length,
    };

    // Get classes and IDs for styling reference
    const styleReferences = {
      classes: $("[class]")
        .map((i, el) => $(el).attr("class"))
        .get()
        .slice(0, 20),
      ids: $("[id]")
        .map((i, el) => $(el).attr("id"))
        .get()
        .slice(0, 20),
    };

    return JSON.stringify({
      layout: layoutInfo,
      styleReferences: styleReferences,
    });
  } catch (error) {
    return `Error analyzing UI structure: ${error.message}`;
  }
}

async function generateClonedHTML(websiteData = "") {
  try {
    let data;

    // Try to parse the input data
    try {
      const parsedInput = JSON.parse(websiteData);

      // Check if this is a file reference for large data
      if (parsedInput.dataRef && parsedInput.dataRef.endsWith(".json")) {
        console.log(`📂 Loading data from file: ${parsedInput.dataRef}`);
        try {
          const fileContent = await fs.readFile(parsedInput.dataRef, "utf8");
          data = JSON.parse(fileContent);
          console.log(`✅ Successfully loaded data from file: ${data.title}`);
        } catch (fileError) {
          console.log(`❌ Error reading data file: ${fileError.message}`);
          return `Error reading data file: ${fileError.message}`;
        }
      } else {
        // Direct data
        data = parsedInput;
      }
    } catch (parseError) {
      // If parsing fails, check if it's a truncated string and try to handle it
      console.log(
        `⚠️ JSON parsing failed, attempting to handle truncated data...`
      );

      // Try to find the URL in the raw string if JSON parsing fails
      const urlMatch = websiteData.match(/"url":"([^"]+)"/);
      const titleMatch = websiteData.match(/"title":"([^"]+)"/);

      if (urlMatch && titleMatch) {
        // Create a minimal data object with extracted info
        data = {
          url: urlMatch[1],
          title: titleMatch[1],
          bodyContent: "<!-- Content was truncated during processing -->",
          inlineStyles: "",
          externalStylesheets: [],
          metaTags: [],
          charset: "UTF-8",
          viewport: "width=device-width, initial-scale=1.0",
        };
        console.log(
          `✅ Extracted basic info from truncated data: ${data.title} - ${data.url}`
        );
      } else {
        return `Error parsing website data: ${parseError.message}. Data appears to be truncated.`;
      }
    }

    // Check if we have the required URL field
    if (!data.url) {
      return "Error: Website data must contain a 'url' field. The data may be incomplete or corrupted.";
    }

    // Validate URL
    let urlObj;
    try {
      urlObj = new URL(data.url);
    } catch (urlError) {
      return `Error: Invalid URL '${data.url}': ${urlError.message}`;
    }

    // Create folder name based on website URL
    const siteName = urlObj.hostname.replace("www.", "").replace(/\./g, "-");
    const outputDir = `./cloned-${siteName}`;

    // Create output directory
    await fs.mkdir(outputDir, { recursive: true });

    // Clean body content - remove problematic URLs and scripts
    let cleanBodyContent =
      data.bodyContent || "<!-- No body content available -->";

    // Only process body content if it's not the placeholder
    if (
      cleanBodyContent !== "<!-- Content was truncated during processing -->"
    ) {
      // Unescape the content that was escaped for JSON transport
      cleanBodyContent = cleanBodyContent
        .replace(/\\"/g, '"') // Unescape quotes
        .replace(/\\\\/g, "\\"); // Unescape backslashes

      // Replace relative image sources with placeholder or absolute URLs
      cleanBodyContent = cleanBodyContent.replace(
        /src="(?!http)([^"]+)"/g,
        (match, src) => {
          if (src.startsWith("//")) {
            return `src="https:${src}"`;
          } else if (src.startsWith("/")) {
            return `src="${data.url}${src}"`;
          } else {
            return `src="${data.url}/${src}"`;
          }
        }
      );

      // Remove problematic _next image URLs and replace with placeholders
      cleanBodyContent = cleanBodyContent.replace(
        /_next\/image\?url=[^"&]+/g,
        "data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAwIiBoZWlnaHQ9IjIwMCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cmVjdCB3aWR0aD0iMTAwJSIgaGVpZ2h0PSIxMDAlIiBmaWxsPSIjZGRkIi8+PHRleHQgeD0iNTAlIiB5PSI1MCUiIGZvbnQtZmFtaWx5PSJBcmlhbCIgZm9udC1zaXplPSIxNCIgZmlsbD0iIzk5OSIgdGV4dC1hbmNob3I9Im1pZGRsZSIgZHk9Ii4zZW0iPkltYWdlPC90ZXh0Pjwvc3ZnPg=="
      );
    }

    // Generate HTML content with proper structure
    const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="${data.charset || "UTF-8"}">
    <meta name="viewport" content="${
      data.viewport || "width=device-width, initial-scale=1.0"
    }">
    <title>${data.title || "Cloned Website"}</title>
    ${data.metaTags ? data.metaTags.slice(0, 10).join("\n    ") : ""}
    <link rel="stylesheet" href="styles.css">
    ${
      data.inlineStyles
        ? `
    <style>
        /* Inline styles from original site */
        ${data.inlineStyles}
    </style>`
        : ""
    }
</head>
<body>
    ${cleanBodyContent}
</body>
</html>`;

    // Generate comprehensive CSS
    const cssContent = `/* CSS Reset and Basic Styles */
* {
    margin: 0;
    padding: 0;
    box-sizing: border-box;
}

body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
    line-height: 1.6;
    color: #333;
}

/* Common layout styles */
header, .header, #header {
    background: #f8f9fa;
    padding: 1rem;
    border-bottom: 1px solid #dee2e6;
}

nav, .nav, .navigation {
    background: #343a40;
    padding: 0.5rem 1rem;
}

nav a, .nav a, .navigation a {
    color: white;
    text-decoration: none;
    margin-right: 1rem;
}

main, .main, .content {
    padding: 2rem;
    min-height: 60vh;
}

footer, .footer, #footer {
    background: #f8f9fa;
    padding: 1rem;
    border-top: 1px solid #dee2e6;
    margin-top: auto;
}

/* Responsive design */
@media (max-width: 768px) {
    main, .main, .content {
        padding: 1rem;
    }
    
    nav, .nav, .navigation {
        padding: 0.5rem;
    }
}

/* Tailwind-like utility classes for better compatibility */
.min-h-screen { min-height: 100vh; }
.antialiased { -webkit-font-smoothing: antialiased; }
.bg-black { background-color: #000; }
.text-white { color: #fff; }
.flex { display: flex; }
.items-center { align-items: center; }
.justify-center { justify-content: center; }
.p-4 { padding: 1rem; }
.m-4 { margin: 1rem; }
.rounded { border-radius: 0.25rem; }
.shadow { box-shadow: 0 1px 3px rgba(0,0,0,0.12), 0 1px 2px rgba(0,0,0,0.24); }

/* Additional styles for modern websites */
img {
    max-width: 100%;
    height: auto;
}

a {
    color: #007bff;
    text-decoration: none;
}

a:hover {
    text-decoration: underline;
}
`;

    // Write files
    await fs.writeFile(path.join(outputDir, "index.html"), htmlContent);
    await fs.writeFile(path.join(outputDir, "styles.css"), cssContent);

    // Create a simple README
    const readmeContent = `# Cloned UI from ${data.url}

This is a cloned version of the UI from: ${data.url}

## Files:
- index.html: Main HTML file
- styles.css: Stylesheet with reset and utility classes

## Notes:
- Original website: ${data.title}
- Generated with Puppeteer for dynamic content rendering
- Images may be replaced with placeholders
- Some dynamic features may not work as they require JavaScript

## To view:
Open index.html in your browser.

Generated on: ${new Date().toLocaleString()}
`;

    await fs.writeFile(path.join(outputDir, "README.md"), readmeContent);

    // Clean up temporary data file if it exists
    try {
      if (websiteData.includes("temp_website_data.json")) {
        await fs.unlink("./temp_website_data.json");
        console.log(`🗑️ Cleaned up temporary data file`);
      }
    } catch (cleanupError) {
      // Ignore cleanup errors
    }

    return `Successfully generated cloned UI in ${outputDir}/ directory. Files created: index.html, styles.css, README.md. ${
      cleanBodyContent === "<!-- Content was truncated during processing -->"
        ? "Note: Content was truncated during processing, basic structure generated."
        : "Full content processed successfully."
    }`;
  } catch (error) {
    return `Error generating cloned HTML: ${error.message}`;
  }
}

async function takeScreenshot(url = "") {
  let browser;
  try {
    console.log(`📸 Taking screenshot of: ${url}`);

    // Launch Puppeteer browser
    browser = await puppeteer.launch({
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-accelerated-2d-canvas",
        "--no-first-run",
        "--no-zygote",
        "--disable-gpu",
      ],
    });

    const page = await browser.newPage();

    // Set viewport for consistent screenshots
    await page.setViewport({ width: 1920, height: 1080 });

    // Navigate to the page
    await page.goto(url, {
      waitUntil: "networkidle2",
      timeout: 30000,
    });

    // Wait for content to load
    await new Promise((resolve) => setTimeout(resolve, 3000));

    // Create screenshots directory
    const screenshotsDir = "./screenshots";
    await fs.mkdir(screenshotsDir, { recursive: true });

    // Generate screenshot filename
    const urlObj = new URL(url);
    const siteName = urlObj.hostname.replace("www.", "").replace(/\./g, "-");
    const screenshotPath = path.join(
      screenshotsDir,
      `${siteName}-${Date.now()}.png`
    );

    // Take screenshot
    await page.screenshot({
      path: screenshotPath,
      fullPage: true,
      type: "png",
    });

    console.log(`✅ Screenshot saved: ${screenshotPath}`);
    return `Screenshot saved successfully at: ${screenshotPath}`;
  } catch (error) {
    console.log(`❌ Error taking screenshot: ${error.message}`);
    return `Error taking screenshot: ${error.message}`;
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}

const TOOL_MAP = {
  fetchWebpageContent: fetchWebpageContent,
  analyzeUIStructure: analyzeUIStructure,
  generateClonedHTML: generateClonedHTML,
  takeScreenshot: takeScreenshot,
};

const client = new OpenAI();
// const client = new OpenAI({
//   apiKey: "AIzaSyANXTC10S1E5M99IKC7zVTH7IYFlKaVKzI",
//   baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/"
// });

async function main() {
  // These api calls are stateless (Chain Of Thought)
  const SYSTEM_PROMPT = `
    You are an AI assistant who works on START, THINK and OUTPUT format.
    For a given user query first think and breakdown the problem into sub problems.
    You should always keep thinking and thinking before giving the actual output.
    
    Also, before outputing the final result to user you must check once if everything is correct.
    You also have list of available tools that you can call based on user query.
    
    For every tool call that you make, wait for the OBSERVATION from the tool which is the
    response from the tool that you called.

    Available Tools:
    - fetchWebpageContent(url: string): Uses Puppeteer to fetch and extract HTML content, styles, and metadata from a webpage after JavaScript execution. Returns JSON with title, bodyContent, inlineStyles, externalStylesheets, metaTags, etc.
    - analyzeUIStructure(htmlContent: string): Analyzes the structure and layout of HTML content to understand UI components
    - generateClonedHTML(websiteData: string): Generates cloned HTML and CSS files based on extracted website data. Input should be the JSON output from fetchWebpageContent.
    - takeScreenshot(url: string): Takes a full-page screenshot of the website and saves it to screenshots directory

    IMPORTANT: For UI cloning workflow:
    1. First call fetchWebpageContent(url) to get website data (this now uses Puppeteer for dynamic content)
    2. Optionally call takeScreenshot(url) to capture visual reference
    3. Optionally call analyzeUIStructure(htmlContent) for analysis  
    4. Then call generateClonedHTML(websiteData) with the COMPLETE JSON output from step 1 - DO NOT pass partial data or truncated strings

    CRITICAL: When calling generateClonedHTML, you MUST pass the complete JSON response from fetchWebpageContent, not just parts of it. The JSON must include the 'url' field and all other data.

    Rules:
    - Strictly follow the output JSON format - NEVER include any text outside the JSON object
    - Your response must be ONLY a valid JSON object, nothing else
    - Always follow the output in sequence that is START, THINK, OBSERVE and OUTPUT.
    - Always perform only one step at a time and wait for other step.
    - Alway make sure to do multiple steps of thinking before giving out output.
    - For every tool call always wait for the OBSERVE which contains the output from tool
    - Do not include explanatory text before or after the JSON

    Output JSON Format (STRICT):
    { "step": "START | THINK | OUTPUT | OBSERVE | TOOL" , "content": "string", "tool_name": "string", "input": "STRING" }

    Example:
    User: Hey, create a UI clone for google.com with HTML/CSS and images?
    ASSISTANT: { "step": "START", "content": "The user is intertested in the UI clone of google.com" } 
    ASSISTANT: { "step": "THINK", "content": "Let me see if there is any available tool for this query" } 
    ASSISTANT: { "step": "THINK", "content": "Let me First call fetchWebpageContent(url) to get website data (this now uses Puppeteer for dynamic content)"}
    ASSISTANT: { "step": "THINK", "content": "Then optionally call takeScreenshot(url) to capture visual reference"}
    ASSISTANT: { "step": "THINK", "content": "Then optionally call analyzeUIStructure(htmlContent) for analysis "}
    ASSISTANT: { "step": "THINK", "content": "Then then call generateClonedHTML(websiteData) with the COMPLETE JSON, DO NOT pass partial data or truncated strings"}
    ASSISTANT: { "step": "THINK", "content": "When calling generateClonedHTML, you MUST pass the complete JSON response from fetchWebpageContent, not just parts of it. The JSON must include the 'url' field and all other data."}
    DEVELOPER: { "step": "OBSERVE", "content": "Cloned successfully and folder created with name cloned-google-com" }
    ASSISTANT: { "step": "THINK", "content": "Great, I got the cloned UI" }
    ASSISTANT: { "step": "OUTPUT", "content": "Cloned UI is in folder cloned-google-com" }
  `;

  const messages = [
    {
      role: "system",
      content: SYSTEM_PROMPT,
    },
    {
      role: "user",
      content:
        "Clone the UI of https://google.com website - fetch the content, analyze the structure, and generate HTML/CSS files inside a folder named as the cloned website",
    },
  ];

  while (true) {
    const response = await client.chat.completions.create({
        model: "gpt-4.1-mini",
    //   model: "gemini-2.0-flash",
      messages: messages,
    });

    const rawContent = response.choices[0].message.content;
    let parsedContent;

    try {
      parsedContent = JSON.parse(rawContent);
    } catch (jsonError) {
      console.log(`❌ JSON Parse Error: ${jsonError.message}`);
      console.log(`Raw content: ${rawContent.substring(0, 500)}...`);

      // Try to extract JSON from the response if it's embedded
      const jsonMatch = rawContent.match(/\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/);
      if (jsonMatch) {
        try {
          parsedContent = JSON.parse(jsonMatch[0]);
          console.log(`✅ Extracted JSON successfully`);
        } catch (extractError) {
          console.log(`❌ Failed to extract JSON: ${extractError.message}`);
          break;
        }
      } else {
        console.log(`❌ No valid JSON found in response`);
        break;
      }
    }

    messages.push({
      role: "assistant",
      content: JSON.stringify(parsedContent),
    });

    if (parsedContent.step === "START") {
      console.log(`🔥`, parsedContent.content);
      continue;
    }

    if (parsedContent.step === "THINK") {
      console.log(`\t🧠`, parsedContent.content);
      continue;
    }

    if (parsedContent.step === "TOOL") {
      const toolToCall = parsedContent.tool_name;
      if (!TOOL_MAP[toolToCall]) {
        messages.push({
          role: "developer",
          content: `There is no such tool as ${toolToCall}`,
        });
        continue;
      }

      try {
        const responseFromTool = await TOOL_MAP[toolToCall](
          parsedContent.input
        );

        // Display truncated version for console output
        const displayResponse =
          responseFromTool.length > 500
            ? responseFromTool.substring(0, 500) + "... [truncated for display]"
            : responseFromTool;

        console.log(
          `🛠️: ${toolToCall}(${parsedContent.input.substring(0, 100)}${
            parsedContent.input.length > 100 ? "..." : ""
          }) = `,
          displayResponse
        );

        // Send the FULL response to the AI (not truncated) to maintain JSON integrity
        messages.push({
          role: "developer",
          content: JSON.stringify({
            step: "OBSERVE",
            content: responseFromTool, // Full response, not truncated
          }),
        });
      } catch (toolError) {
        console.log(`❌ Tool Error: ${toolError.message}`);
        messages.push({
          role: "developer",
          content: JSON.stringify({
            step: "OBSERVE",
            content: `Error: ${toolError.message}`,
          }),
        });
      }
      continue;
    }

    if (parsedContent.step === "OUTPUT") {
      console.log(`🤖`, parsedContent.content);
      break;
    }
  }

  console.log("Done...");
}

main();
