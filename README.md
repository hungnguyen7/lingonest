# LingoNest

Translate English ↔ Vietnamese, fix English grammar and rewrite text on any web page. A
DeepL-style browser extension for Chrome, Edge, Brave and Firefox, backed by your own
LingoNest server. The server runs the language model itself (Ollama) or passes the text
to a model API such as Groq: your text goes to your server and to the model provider you
chose, nowhere else.

**Installing:** download the latest
[extension zip](https://github.com/hungnguyen7/lingonest/releases/latest/download/lingonest-extension.zip),
unzip it into a folder you keep and load that folder with **Load unpacked** in
`chrome://extensions`: step by step in [Installing the extension](docs/setup.md#from-a-release).
Firefox: download the [Firefox package](https://github.com/hungnguyen7/lingonest/releases/latest/download/lingonest-firefox.xpi)
and drag it onto a Firefox window ([details](docs/setup.md#firefox)).
See [docs/setup.md](docs/setup.md) for the server and the model, or
[docs/local-setup.md](docs/local-setup.md) to run the server on your own computer.

<p align="center"><img src="docs/images/translate.png" alt="Translation panel opened on a selected paragraph" width="600"></p>

## Features

| | What it does |
|---|---|
| **Translate** | English ↔ Vietnamese. The direction is detected automatically (text with Vietnamese accents goes to English, anything else to Vietnamese); ⇄ flips it. |
| **Fix grammar** | Corrects grammar, spelling and punctuation, shown as a word-by-word diff. Sentences that are already correct stay unchanged. **Explain** lists each fix and why, in Vietnamese or English. |
| **Rewrite** | Rewrites text in a tone (Formal, Casual, Friendly, Polite, Concise, Confident, Simple, Academic) or in **your own style**, described in your words and saved for next time. |
| **Dictionary** | For a single word or short phrase: IPA, the meaning *in the sentence where you found it*, up to 3 senses with bilingual examples, and pronunciation. |
| **Replace in place** | In any text box or editor (Gmail, Slack, Teams, …), swaps the selected text for the translation or the corrected text. `Ctrl+Z` undoes it. |
| **Retry** | Asks again for a different wording. |
| **History** | The last 50 results, stored only in your browser. Can be turned off. |

Results stream in as the model writes them.

## How to use

### Selection icon

Select text on any page and a small LingoNest icon appears next to it. Click it to open the
**panel**:

<img src="docs/images/selection-icon.png" alt="The LingoNest icon next to selected text" width="600">

- It opens on **Translate**; a single word opens the **dictionary card** instead.
- The tabs at the top switch to **Grammar** or **Rewrite** on the same text.
- Below the result: **Copy**, **Try again**, **Explain** (grammar), the tone picker
  (rewrite), and **Replace** when the text was selected in a text box.
- Close it with ×, `Esc`, or a click anywhere outside it.

| Fix grammar | Dictionary (a single word) |
|---|---|
| <img src="docs/images/grammar.png" alt="Grammar check with a word-by-word diff" width="420"> | <img src="docs/images/dictionary.png" alt="Dictionary card for a selected word" width="420"> |

Don't want the icon on a site? Hover it and click its small ×, or list sites in Settings.
It can also be turned off completely in Settings.

### Keyboard shortcuts

LingoNest sets no shortcuts by default, so it never takes a key another extension or the
browser already uses. Assign the ones you want: Settings → **How to use** → **Change
shortcuts** (Chrome: `chrome://extensions/shortcuts`; Firefox: `about:addons` → ⚙ →
**Manage Extension Shortcuts**). Then select text and press them:

| Command | Action |
|---|---|
| Translate the selected text | Opens the panel (a single word opens the dictionary) |
| Fix grammar of the selected text | Opens the panel |
| Translate the selection and replace it in place | Without opening the panel |
| Fix grammar of the selection and replace it in place | Without opening the panel |
| Look up the selected word | Dictionary |

Pick combinations the browser does not use already, e.g. `Alt+Shift` with a letter.
Settings → **How to use** shows the shortcuts that are active.

**Writing in Vietnamese, sending in English:** type your message with accents, select it
(`Ctrl+A` for the whole box), press your shortcut for *Translate the selection and replace
it in place*. The text becomes English in place;
`Ctrl+Z` brings your original back. If you keep typing while it works, nothing is
overwritten and the result is offered to copy instead. If an editor refuses the text, a
**Copy result** button appears.

<img src="docs/images/inplace-before.png" alt="A Vietnamese message selected in a text box" width="560"><br>
<img src="docs/images/inplace-after.png" alt="The same text box after translate and replace: the message is now English" width="560">

### Right-click menu

Select text, right-click → **LingoNest** → Translate, Look up, Fix grammar, or
Rewrite ▸ *tone*. In a text box you also get **Translate and replace** and
**Fix grammar and replace**.

### Popup

Click the LingoNest icon in the browser toolbar for a DeepL-style window: type or paste text,
pick Translate, Fix grammar or Rewrite, and press `Ctrl+Enter`. The **History** button at
the top opens the history; click an entry to see it again. What you type is kept while the browser is open.

<img src="docs/images/popup.png" alt="The toolbar popup translating Vietnamese to English" width="380">

### Your own rewrite styles

A style is a name plus a short description of how to write, for example **IT simple**:
*"basic but advanced when using IT technology words"*.

1. In any tone picker choose **+ New style…** (or open Settings → **Rewrite styles**).
2. Enter a name and the description (up to 300 characters), then **Save style**.
3. The style appears under **My styles** in the popup and the panel, and in the right-click
   menu under Rewrite ▸.

| Settings → Rewrite styles | Rewriting with the style |
|---|---|
| <img src="docs/images/settings-styles.png" alt="A saved style named IT simple in Settings" width="420"> | <img src="docs/images/rewrite-style.png" alt="The panel rewriting a message with the IT simple style" width="420"> |

Edit or delete styles in Settings. They sync with your browser profile (Chrome sync, or your
Firefox account), up to 20 styles.
Short, concrete descriptions work best ("short sentences, no emoji, keep technical terms").

### Settings

Toolbar icon → ⚙, or right-click the toolbar icon → Options:

<img src="docs/images/settings-server.png" alt="Server connection settings: server URL, API token and Groq API key, connected" width="520">

- **Server connection:** server URL, API token and your **Groq API key** (when the server
  asks for one), with a connection test.
- **Explain grammar fixes in:** Vietnamese (default) or English.
- **Show icon when selecting text**, and the sites where it is hidden.
- **Keep history**, and clearing it.
- **Rewrite styles:** your own styles (see below).
- **How to use:** the active shortcuts and a link to change them.

## Privacy

- Text is sent only to the server you configure, and only when you choose an action. If
  that server uses a model API such as Groq, it passes the text on to it.
- If the server uses your own Groq key, the key goes to that server with each request and
  on to Groq. It is kept in this browser only (not synced) and never stored on the server.
- The server stores nothing; history stays in your browser.
- The extension can read every page so that the selection icon works, but it only watches
  for a selection.

Planned: a vocabulary notebook.
