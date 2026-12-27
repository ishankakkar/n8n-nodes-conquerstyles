# ConquerStyles for n8n

Finished website sections, kits and templates your AI restyles to one consistent style.

One consistent style across everything your AI makes: finished website sections, kits and templates, restyled to your colours and fonts. Free account to start.

Two [n8n](https://n8n.io) nodes over the hosted [ConquerStyles](https://conquerstyles.com) service, with your own key.

**ConquerStyles**

| Resource | Operation | What it gives |
| --- | --- | --- |
| Library Item | Search | One result each, with its ID, page and preview picture. Spends no credits. |
| Library Item | Get | The files of one item, as binary data. A new item is taken only when Allow Spending Credits is on; otherwise the step stops and says the price. |
| Page | Check | What is wrong with a page's HTML and how to put it right |
| Site | Get Many, Get Weekly Numbers | Your sites; views, visitors and visits of the last 7 days |

**ConquerStyles Trigger** starts a workflow when an uptime check of a site goes down or comes back up. It tells each outage once, when it begins and when it ends, also one that began and ended between two looks; nothing arrives on its first run. Each time it asks the service counts as one call of your plan; it asks at most every 30 minutes unless you set it otherwise. For an alert the moment something fails, use the email alerts of your ConquerStyles account.

## Install

In n8n: Settings, Community nodes, Install, `n8n-nodes-conquerstyles`. Then add a **ConquerStyles API** credential with a key from your account (a free account is enough).

## Weekly numbers by email, as an example

Schedule Trigger (Monday) then ConquerStyles (Site, Get Weekly Numbers) then your email node. The step's output holds the week's numbers: look at it once and put the fields you want into the email's text. Sites and their numbers need analytics on your account, which not every account includes.
