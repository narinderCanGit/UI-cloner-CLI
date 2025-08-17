# UI Cloning Agent

An AI-powered agent that can clone the UI of any website by fetching its content, analyzing the structure, and generating clean HTML/CSS files.

## Features

- **Website Content Fetching**: Extracts HTML, CSS, and metadata from any URL
- **UI Structure Analysis**: Analyzes layout components, navigation, headers, footers, etc.
- **HTML/CSS Generation**: Creates clean, organized HTML and CSS files
- **Multi-tool Workflow**: Uses multiple specialized tools in sequence
- **AI-Powered Decision Making**: Intelligently determines the best approach for each website

## Tools Available

1. **fetchWebpageContent(url)**: Fetches and extracts HTML content, styles, and metadata
2. **analyzeUIStructure(htmlContent)**: Analyzes UI components and layout structure
3. **generateClonedHTML(websiteData)**: Generates organized HTML/CSS files

## Setup

1. Install dependencies:
   ```bash
   pnpm install
   ```

2. Create a `.env` file with your OpenAI API key:
   ```bash
   # Edit .env and add your OPENAI_API_KEY
   ```

3. Run the agent:
   ```bash
   npm start
   ```

## Usage

The agent follows a structured workflow:

1. **START**: Understands the user request
2. **THINK**: Breaks down the problem into steps
3. **TOOL**: Executes appropriate tools
4. **OBSERVE**: Processes tool results
5. **OUTPUT**: Provides final result

### Example Usage

To clone a website UI, simply modify the user query in `agent.js`:

```javascript
{
  role: "user",
  content: "Clone the UI of https://example.com website - fetch the content, analyze the structure, and generate HTML/CSS files"
}
```

### Generated Output

The agent will create a `cloned-ui/` directory containing:
- `index.html`: Main HTML file with extracted content
- `styles.css`: CSS file with reset styles and extracted styles
- `README.md`: Information about the cloned website

## Workflow Example

1. **Fetch Content**: Downloads HTML, extracts styles, metadata
2. **Analyze Structure**: Identifies headers, navigation, content areas
3. **Generate Files**: Creates clean HTML/CSS with proper structure
4. **Provide Summary**: Reports on successful generation

## Customization

You can easily add more tools by:

1. Creating a new async function
2. Adding it to the `TOOL_MAP`
3. Updating the `SYSTEM_PROMPT` with tool description

## Requirements

- Node.js 18+
- OpenAI API key
- Internet connection for fetching websites

