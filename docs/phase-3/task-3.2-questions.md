# Task 3.2 — Questions to investigate

Short answers in plain words, so that they can be explained to the next person. Task 3.2 lists six
questions (spec lines 475–480), answered in section 2. Section 1 answers the seven general questions
(spec lines 71–77) for the Shopify Admin GraphQL API, which this task adds. Built 2026-11-30. The
alternatives and trade-offs are in `task-3.2-design.md`.

## 1. The seven general questions, for the Shopify Admin GraphQL API

The Admin API is how an app reads and changes a store's data: its products, collections, orders and
settings. Shopify offers it as GraphQL: one address, where each request is a query naming the fields
it wants.

**What problem does it solve?** An app needs a store's data, and the owner must not hand over a
database or a password. The API gives the app exactly the data its scopes allow, through a key the
owner approved.

**Why did we choose it?**

- The spec asks for it (line 460).
- Shopify calls its REST Admin API legacy, and new public apps must use GraphQL.
- One query returns an order with its items inside, in one request.

**What alternatives did we consider?**

- The REST Admin API: legacy, closed to new public apps, and an order and its items are two
  requests.
- Bulk operations: Shopify runs one big query in the background and hands back a file. They suit a
  full export, not a page read on demand.
- Shopify's library, `@shopify/shopify-api`: a client that sends queries for us. It brings its own
  sessions and error handling, which we would bend to fit Nest.

**What are its limitations?**

- Every query costs points, and each store's bucket refills at a fixed rate. A large walk waits on
  that refill.
- One query can cost at most 1,000 points, and one page holds at most 250 items.
- A list inside a list multiplies the cost, so nested pages must stay small.
- Without `read_all_orders`, only the last 60 days of orders come back.
- Each API version is supported for about a year, so the app must move to a newer version on time.
- Orders are protected customer data. Shopify answers order queries only for an app that declared
  that access.

**When would we choose differently?**

- A full export of a large store: bulk operations.
- Knowing about a change as it happens: Shopify's webhooks, messages Shopify sends when something
  changes, instead of asking again and again.

**What could go wrong in production?**

- Shopify is slow or down. Reads fail with a 503, and the caller tries again later from its last
  bookmark.
- The owner removes a scope or uninstalls the app. Queries are refused, and the store has to install
  again.
- The API version the app uses stops being supported. Queries break until the app moves to a newer
  version.
- Shopify changes or drops a field. The answer no longer matches our shape, and the read fails
  loudly instead of saving wrong data.

**How would the system behave under increased load?**

- Each store has its own bucket of points, so more stores do not slow each other down.
- More work for one store makes it wait for refills. Reads slow down instead of failing, until a
  wait would pass Shopify's limits.
- Many stores walked at once means many open requests from one app process, so the work would need
  to be spread out over time or across workers.

## 2. Questions 1 to 6

### 1. Why GraphQL instead of REST?

With GraphQL, the client asks for exactly the fields it needs, and one request can pull data from
several places at once.

### 2. How does cursor-based pagination work?

The server returns a page and a bookmark that points to the last item on it. To get the next page,
you send that bookmark back.

### 3. What is Shopify's GraphQL query-cost system?

It is a points system, like a prepaid card. Every query costs points, and the app has a balance that
refills every second. When the balance is too low, Shopify blocks the query until the card refills.
Asking for more items costs more: 100 products cost more than 10.

### 4. What happens when the API throttles a request?

The request is rejected and does not run. The answer holds a "Throttled" error instead of data. To
fix it:

1. Wait a moment, so the points top back up.
2. Retry the same query.
3. If it keeps happening, write a smaller query.

### 5. When should bulk operations be used?

When there is a huge amount of data to export at once, such as all products, all orders, or a full
export. A bulk operation runs on Shopify's side, with no maximum query cost and no rate limit per
query.

### 6. How should external API integrations implement retry and timeout policies?

Set timeouts. Retry only temporary failures, a few times, with growing waits and random jitter. Make
writes safe to repeat. Stop calling when the API keeps failing.

## 3. Why we picked what we picked

A retriever is a piece of our code that asks Shopify for one page of one kind of data, for one
store, and returns it in our own shape.

**What the task builds**

- **Retrievers only, saving nothing (decision 1).** A route that returns Shopify data needs to know
  who is asking, which is Task 3.3. Saving rows is Task 5.1.
- **Our own row shape (decision 2).** Every caller gets numbers for ids and decimal strings for
  money, the same as our tables. Shopify's own shape would change with every API version.
- **One page per call (decision 4).** A failure on page 150 keeps the 149 pages before it, and the
  caller restarts from its last bookmark.
- **Another row named by its Shopify id (decision 13).** A variant says `productShopifyId: 123`, one
  plain number, and `null` when the product is gone.

**Errors, throttling and scopes**

- **Errors sorted by what the caller must do (decision 6).** "Try later" is a 503. "Our query is
  wrong" is a logged 500. A half answer is never passed on.
- **One wait and one retry on throttling (decision 5).** The wait is worked out from Shopify's own
  numbers: the points missing, divided by the refill rate. A second refusal is a 503.
- **The wait is at most 10 seconds (decision 14).** That is Shopify's largest query over its slowest
  refill. A longer wait means a wrong number, so the call fails at once.
- **A missing scope learned from Shopify's answer (decision 7).** `ACCESS_DENIED` means the store
  installs again. The keys are kept, because they still work for what was granted.
- **The sender knows no store ids (decision 23).** Only the store-level sender turns a refusal into
  "this store must install again", so no retriever can forget to.
- **The 409 names the missing scope (decision 32).** Shopify's message travels inside the error, so
  the log line says which scope.

**The store information**

- **The install's shop query became the shop retriever (decision 3).** All five kinds of data follow
  the same error rules.
- **Retrievers take our store id (decision 8).** They get a fresh key inside each call, so a long
  walk does not fail when a key expires. The shop retriever takes the address and key, because the
  install calls it before the store row exists.
- **`getStoreAccess` returns the address and the key together (decision 9).** One read, so the two
  cannot disagree.

**Products, variants, collections, orders**

- **Products and variants as two lists (decision 10).** Each page can be full, with 250 rows, and no
  product needs a second bookmark for its variants.
- **Collections, then one walk per collection for its products (decision 11).** The collection's own
  order gives each product its position.
- **The collection-products bookmark carries the next position (decision 24).** A retry or a restart
  numbers products correctly with nothing else to keep.
- **A deleted collection reads as empty (decision 38).** A collection removed during a walk does not
  stop the walk on every try.
- **Order items inside their orders, the rest fetched only when needed (decision 12).** Most orders
  need no extra call, and Shopify has no list of items across orders.
- **A deleted order reads as empty (decision 42).** The same answer as for a collection.
- **250 per page, 50 orders with 15 items each (decision 15).** A walk costs the same points at any
  page size, so the largest page sends the fewest requests.

**Which field fills which column**

- **`placed_at` from `processedAt` (decision 25).** An imported order keeps its real day instead of
  the day the store moved.
- **Money in the store's own currency (decision 26).** A store's orders add up without a currency
  rate.
- **The item price after every discount (decision 27).** Revenue is what the customer actually paid.
- **A missing payment status passes through as null (decision 28).** One odd order does not block
  the store's walk on every try.
- **`placed_on` is the store's own day (decision 29).** Daily counts run midnight to midnight where
  the owner is.
- **An empty vendor or product type becomes null (decision 30).** "None" has one value, not two.

**What orders need**

- **All orders Shopify returns, the last 60 days (decision 16).** Shopify's 60-day rule lives in one
  place, Shopify, instead of being written again by us.
- **Protected customer data declared, Level 1 only (decision 17).** The orders query asks for no
  names, emails, phones or addresses, so no Level 2 field is claimed.
- **Analytics as the reason (step 11).** It is the app's one use of the orders.
- **The README row last in the table (step 11).** The other rows follow the version form in order.
  This one lives on the Settings page.

**Code layout and names**

- **One folder, `src/retrieval/` (decision 19).** Every Shopify read sits in one place, not spread
  over five feature folders.
- **`Shopify…Retriever` and `retrieve…` (decision 20).** "Retrieve" is the spec's verb. "Shopify"
  says where the rows come from.
- **The renames reach `AGENTS.md` (decision 22).** The rulebook names no method that no longer
  exists.
- **A Shopify id becomes a number in one place (decision 33).** One schema checks the form and
  returns the number, for every retriever.
- **`RetrievedPage` in its own file (decision 34).** It is the shape every retriever returns, not a
  products thing.
- **`NewProductVariant` beside `NewProduct` (decision 35).** Variants belong to products, and the
  type is built the way every `New…` type is.
- **A Shopify page read in one place (decision 36).** One schema checks the page and its bookmark
  for every retriever.
- **`NewCollection` in the collections repository file (decision 37).** Collections are not part of
  products, and Task 5.1 fills that file.
- **The collection id written back in the retriever (decision 39).** One use did not need a shared
  function.
- **Shopify's id form shared at its second use (decision 40).** The form is written once.
- **The money check shared at its second use (decision 41).** Every amount is checked the same way.
- **The store's day in its own file (decision 43).** Each timezone case is tested on its own, not
  through a whole order.
- **The orders retriever split into three files (decision 44).** Item check, order check, and the
  queries: one job each.
- **Queries written across lines with a `graphql` tag (decision 45).** They are readable in the code
  and sent on one line, and a change of spaces breaks no test.
- **Query text in `src/retrieval/queries/` (decision 46).** Code and long text are not mixed in one
  file.

**Tests**

- **A unit test per file, with Shopify's address replaced (decision 21).** Each test checks the
  exact query sent and how each answer is read, with no app started.

**The real stores**

- **A check command run once per store in AWS (decision 18).** It proves the retrievers against real
  Shopify answers, with the app's own key, and logs counts, never store data.
- **A query's cost travels with its page (decision 31).** The check reports Shopify's real cost, so
  the 800-point estimate gets confirmed.
- **One shared page reader (decision 47).** One loop follows the bookmarks for all six kinds of
  data.
- **The walk takes one object of the four retrievers (decision 48).** One parameter, narrowed to the
  methods the walk calls.
- **One log line per kind, named as its table (decision 49).** The order items line counts every
  item, including those inside the orders.
- **The lines through the app's own logger (decision 50).** They carry the service, the time and the
  redaction, like every other line.
- **The check builds the app from `AppModule` with no web server (decision 51).** Nest's own wiring,
  with no second module list to fall behind.
- **The counting in its own file (decision 52).** Counting is one job; walking and logging are
  others.
- **The walk in two files (decision 53).** The list of walks in one file, the loop and the lines in
  the other.

**This document**

- **The seven general questions about the Shopify Admin GraphQL API (step 13).** It is the one
  technology this task adds, and spec line 460 names it.
