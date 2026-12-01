# Task 3.3 — Secure credentials: Design

**Date:** 2026-12-01
**Branch:** `feat/task-3.3-secure-credentials`
**Status:** design agreed in chat on 2026-12-01; not yet built.
**Spec:** `docs/Boris-ing.md`, section 5, Task 3.3 (lines 482–500); phase deliverables and acceptance
criteria at lines 522–533; the seven general questions at lines 70–77.

This document records what was decided for Task 3.3 and why. Every decision was taken by Boris in
chat and is marked **(Boris, decision N)**, with the alternatives he rejected. The mechanics are in
§5. Every file is shown in chat before it is written.

---

## 1. Intent

Every installed store has a row in `store_credentials` holding its access token and refresh token as
plain text. Anyone who can read that table can call Shopify as that store. This task encrypts both
tokens before they reach MySQL, with a key that lives in AWS KMS and that only the app's running task
may use, and ties every encrypted value to its own store, so that read-only access to the database
reveals no usable credential (line 533).

## 2. Goals, non-goals

**Goals**

- Every item of spec lines 484–500 traced to a decision (§4.1).
- Both tokens encrypted with envelope encryption under a KMS key, each value bound to its store
  (§4.2, §4.3).
- Only the app's task may encrypt and decrypt; the migration task and the pipeline roles may not
  (§4.3).
- No plain token in the table, the logs or an answer, proven by tests (§4.4, §4.6).
- Store-bound access to the keys proven with two installed stores (§4.7).
- The phase's security architecture document, with the key-rotation behaviour (§4.9).

**Non-goals**

- Routes that return store data, and how a caller proves which store it is: Task 5.2 (lines
  746–753). The 3.2 design doc, §2, puts routes in Task 3.3; the spec does not.
- The comparison of KMS, Secrets Manager and Vault: Task 3.4 (lines 502–520).
- Moving the secrets of Secrets Manager to our key (§4.3).

## 3. Constraints

- A store's access token comes only from `AccessTokensService.getStoreAccess(storeId)` (Task 3.1).
- `installStore` writes the store and its keys in one transaction (Task 3.1).
- Only repositories use Drizzle; every repository method takes `storeId` first (Task 2.4).
- Every migration file keeps the previous image working: add first, remove in a later deploy; a
  column becomes required in three files (Task 2.3).
- No context lookups in infrastructure; every stack pins the region, never the account (Task 1.2).
- A package is added only on Boris's decision of package, version and alternatives.

## 4. Decisions

### 4.1 The spec traced

| Spec | Item | Where |
| --- | --- | --- |
| 486 | AWS KMS | §4.2, §5.5 |
| 487 | AWS Secrets Manager | §4.3 |
| 488 | Appropriate IAM policies | §4.3, §5.5 |
| 492 | Encrypt Shopify access tokens before storing them in MySQL | §4.2, §4.4 |
| 493 | A secure decryption mechanism | §4.3, §4.5, §5.2 |
| 494 | Restrict access to encryption operations | §4.3 |
| 495 | Store application-level secrets securely | §4.3 |
| 496 | Avoid leaking secrets in logs or API responses | §4.6 |
| 497 | Document key-rotation behavior | §4.2, §4.9 |
| 498 | Apply tenant-level authorization | §4.3, §4.7 |
| 500 | Envelope encryption; application-level against RDS encryption at rest | §4.9 |
| 525 | Securely stored credentials | §4.8 |
| 527 | KMS and Secrets Manager infrastructure | §5.5 |
| 528 | Authorization and tenant-isolation tests | §4.7, §5.8 |
| 529 | Security architecture document | §4.9 |
| 533 | Isolated data; credentials safe with read-only database access | §4.7, §4.8 |

### 4.2 Envelope encryption and the key

**(Boris, decision 1)** Envelope encryption. A master key stays in KMS. For each row, KMS hands the
app a fresh data key twice: once plain, once encrypted by the master key. The app encrypts both
tokens with the plain data key in memory, discards it, and stores the encrypted tokens beside the
encrypted data key. To read, KMS decrypts the data key and the app decrypts the tokens. One KMS call
per write, one per read.

Rejected: **KMS encrypts each token directly**: two calls per refresh, and envelope encryption
(line 500) stays theory. **One key of our own in Secrets Manager**: the key sits in the app's memory
for the task's life, one secret plus the table opens every store, and KMS is left out (line 486).

**(Boris, decision 20)** AES-256-GCM in Node's `crypto` module: a random 12-byte starting value per
token, a 16-byte check value, the store id as the label.

Rejected: **ChaCha20-Poly1305**: as safe, faster only on processors without AES instructions, which
ours have. **AES-256-CBC plus a separate signature**: two steps, two chances to get it wrong.

**(Boris, decision 2)** The key lives in the data stack, beside the database whose rows it encrypts,
under the same termination protection. A database restored from a backup needs the same key.

Rejected: **the secrets stack**: it holds only the app's two secrets (Task 3.1). **An eighth stack,
`-keys`**: one more stack to deploy, wire and unprotect for one resource.

**(Boris, decision 3)** When the data stack is deleted, the key is scheduled for deletion with the
longest wait, 30 days. During the wait the key cannot be used and the deletion can be cancelled. A
refresh token dies after 90 days (Task 3.1, §4.6), so a backup's tokens are useless after that.

Rejected: **keep the key**: 1 USD a month forever for dead tokens, and a manual step in the
teardown. **The shortest wait, 7 days**: short for a recovery noticed after a weekend.

**(Boris, decision 4)** Automatic rotation every year, the KMS default. KMS makes new key material
under the same key and keeps every old version; new data keys use the newest, old ones still decrypt.
Nothing in the table changes. The first two rotations add 1 USD a month each; later ones are free.

Rejected: **every 90 days**: the higher price within six months for no gain; the material never
leaves AWS. **No automatic rotation**: nothing happens unless someone remembers, and AWS's security
checks flag it.

**(Boris, decision 21)** The app reads the key's ARN from the plain setting
`TOKEN_ENCRYPTION_KEY_ARN`, given to the app's task only. The key also carries the alias
`alias/commerce-intelligence-<stage>/store-tokens` for people.

Rejected: **the ARN and no alias**: a random id on every screen and in every command. **The alias in
the setting**: one console change could point it at another key and silently change which key
encrypts.

### 4.3 Who may use the key

**(Boris, decision 5)** KMS's default key policy hands the decision to IAM, and the app's task role
alone is granted `kms:GenerateDataKey` and `kms:Decrypt` on the key. The migration task, the deploy
roles and the pull request role get nothing.

Rejected: **a hand-written key policy naming the task role**: an admin can change the policy anyway,
and the key's stack is deployed before the role's, so the role would need a fixed, hand-made name.

**(Boris, decision 6)** Every encryption carries the store's id as its label: KMS's encryption
context `{ storeId }` on the data key, and the same id as the label of each token's AES-GCM step. A
value moved into another store's row fails to decrypt, and CloudTrail records which store's data key
was decrypted.

Rejected: **no label**: isolation rests only on every query being right. **The label plus a rule on
the role's permission that demands it**: the same check in a second place, and decision 5's grant
becomes a hand-written statement.

**(Boris, decision 15)** The three secrets in Secrets Manager (the Shopify client secret, the cookie
secret, the database login) keep AWS's own key for Secrets Manager. Our key encrypts only the tokens
in MySQL. Line 495 is met by Task 3.1's secrets; this task adds no secret.

Rejected: **our key for the secrets**: the secrets stack would depend on the data stack, the pasted
Shopify secret would be touched, and every task would need our key to start. **A second key for the
secrets**: 1 USD a month for what AWS's key does free.

### 4.4 The table

**(Boris, decision 7)** Three columns: the encrypted data key, and one column per encrypted token,
each packing its starting value, check value and encrypted text.

Rejected: **two columns, both tokens in one value**: the table no longer says what a row holds.
**Seven columns**: one fact split into pieces that always move together.

**(Boris, decision 8)** Text: each value is base64 in a `varchar`. Drizzle 0.45's built-in
`varbinary` turns the bytes into text on the way out, which random bytes do not survive.

Rejected: **raw bytes through a column type of our own**: our own code around a Drizzle flaw, for
about a hundred characters per store.

**(Boris, decision 11)** The names: `encrypted_data_key`, `encrypted_access_token`,
`encrypted_refresh_token`.

Rejected: **`*_ciphertext`**: a cryptography word the reader must know, and a long suffix on every
name.

**(Boris, decision 27)** `varchar(512)` each. A 255-character token, the plain column's limit,
becomes 380 characters; the encrypted data key about 248.

Rejected: **exact sizes**: no room if KMS's format or Shopify's tokens grow. **`text`**: no loud
failure on a wrong value, and stored apart from the row.

**(Boris, decision 9)** The plain rows of the two development stores are deleted by a migration; each
store installs again. A migration is SQL and cannot call KMS.

Rejected: **the new app encrypts old rows as it meets them**: code in every Shopify call's path for
two rows, and an unused store keeps its plain tokens. **A one-off script**: a script, its tests and a
task run to save two installs.

Backups taken before the change hold the plain tokens until they age out.

**(Boris, decision 10)** Two deploys. The first adds the encrypted columns as optional, makes the
plain ones optional and deletes the plain rows; its code writes only the encrypted columns. The
second removes the plain columns and makes the encrypted ones required.

Rejected: **one deploy**: the old image fails to install or refresh during the deploy, breaking the
Task 2.3 rule.

### 4.5 The code

**(Boris, decision 12)** `@aws-sdk/client-kms` `^3.1182.0`, AWS's client for KMS alone. It finds the
task role's credentials and signs every request.

Rejected: **our own signed `fetch` calls**: request signing and credential refresh written and tested
by us. The AWS Encryption SDK is out by decision 1.

**(Boris, decision 19)** Two pieces in `src/token-encryption/`. `TokenEncryptionService` encrypts and
decrypts a store's tokens; `KmsDataKeyClient` is the only code that talks to AWS.

Rejected: **one piece calling AWS's client**: the e2e fake would replace the real encryption too, and
the piece would have two reasons to change.

**(Boris, decision 18)** The services encrypt and decrypt: `InstallationService` and
`AccessTokensService`. The repository stores and returns encrypted text only.

Rejected: **the repository**: a second reason to change, a KMS fake in every repository spec, and
the encryption hidden from `getStoreAccess`.

**(Boris, decision 26)** `installStore` takes an encrypt step, as `refreshStoreCredentials` takes a
refresh step: inside the one transaction, once the store row has its id, it calls the step with that
id and writes what comes back. The plain tokens never reach the repository.

Rejected: **two writes**: breaks the one-transaction rule, and a failure between leaves an installed
store with no keys. **Shopify's shop id as the label**: reopens decision 6; every other path uses
our id.

**(Boris, decision 14)** Decrypt on every `getStoreAccess`: one KMS call per Shopify call, the plain
token in memory only for that call.

Rejected: **plain tokens kept in memory until expiry**: an hour in memory, and tasks out of step after
a refresh or uninstall. **Decrypted data keys kept for minutes**: saves milliseconds for keys in
memory and code to expire them.

**(Boris, decision 28)** A failed decryption is loud: a wrong label, a changed value or a KMS refusal
throws an `Error` naming the store, which becomes a 500 logged with its stack; nothing is deleted. A
KMS outage past the client's own three tries is a 500 too.

Rejected: **delete the keys and answer "must authorize"**: wipes the evidence of tampering and turns
an attack into a routine reinstall; a KMS 503 class with no caller to tell it apart.

**(Boris, decision 31)** A KMS answer without the plain or the encrypted key throws an `Error`
naming the store and the missing field, a 500. AWS's client types mark both fields optional; KMS
leaves `Plaintext` out only for a request that names a recipient enclave, which the app never sends.

Rejected: **trusting the type with `!`**: a missing value would fail deeper as a `TypeError` naming
neither KMS nor the store. **A zod schema for the answer**: AWS's client already types the answer,
so a schema checks the same two fields with more code.

**(Boris, decision 32)** A failure at either step of `decryptStoreTokens` throws one `Error` naming
the store, with the original error as its cause: a KMS refusal, KMS unreachable after three tries, a
KMS answer without a key, or AES-GCM refusing a token.

Rejected: **the AES step only**: KMS's own errors do not name the store. **The AES step plus KMS
refusals picked by class**: a list of AWS error classes to keep, only to tell "refused" from
"unreachable", both a 500.

**(Boris, decision 34)** The plain data key is overwritten with zeros in a `finally`, when
encrypting and when decrypting, so it is zeroed also when a step fails.

Rejected: **zeroing on success only**: a refused decryption, the path a changed or copied row takes,
would leave the plain key in memory until Node frees it.

**(Boris, decision 35)** `KmsDataKeyClient` returns the plain key as KMS's own `Uint8Array`: the
check on the answer does one thing, and zeroing the key leaves no copy.

Rejected: **a `Buffer` view over KMS's bytes**: a second step for a type the AES code does not need.
**A copy, then KMS's bytes zeroed**: two copies of the key for a moment.

**(Boris, decision 36)** `StoreTokenCipher` holds a store's plain data key and label and encrypts or
decrypts one token in the §5.2 layout; `TokenEncryptionService` keeps the KMS calls, the zeroing and
the error.

Rejected: **the AES layout inside the service**: two reasons to change in one file, and the key and
the store id passed together into every call.

**(Boris, decision 29)** Each KMS call is limited to 3 seconds per try; with three tries, an outage
fails in about 10 seconds.

Rejected: **10 seconds per try**: about 30 seconds held for a service that answers in milliseconds.
**No limit**: a hung connection holds an install until the load balancer gives up.

**(Boris, decision 13)** Locally, `.env.example` holds a stand-in key ARN so the app starts; nothing
calls KMS locally, because no install runs there (Task 3.1, §4.12). The e2e specs replace
`KmsDataKeyClient` with a fake that returns a data key only for the store it was made for. The unit
spec of `KmsDataKeyClient` replaces AWS's client.

Rejected: **a real key from the laptop**: no local install would use it, and the app would need an
AWS login to start. **A KMS look-alike container**: a new tool in every e2e run that may differ from
KMS.

**(Boris, decision 30)** `TOKEN_ENCRYPTION_KEY_ARN` must have the shape of a KMS key ARN,
`arn:aws:kms:<region>:<account>:key/<id>`. An alias ARN, a bare key id or a typo stops the app at
start, so decision 21's rule, the key itself and never an alias, holds from the first second. The
local stand-in is a key ARN of zeros.

Rejected: **any non-empty text**, as the Shopify settings: an alias or a typo would pass the start
check and surface only at the first install, or work silently through an alias.

### 4.6 Logs and answers

**(Boris, decision 16)** Tests prove the paths that exist. The request log writes the path only, so
Shopify's `code` never reaches it; the `authorization` and `cookie` headers are redacted; an
unexpected error answers a plain 500. The one leak today: a failed query's error message carries
every value sent (Drizzle's `DrizzleQueryError`), and the filter logs it, so a failed credential write
logs the plain tokens. With the encrypted columns, it logs encrypted values only.

Rejected: **a redaction list of token field names**: nothing logs such fields, and pino matches exact
positions only. **Values stripped from every logged database error**: loses what tells which row
failed, for values already encrypted.

### 4.7 Tenant-level authorization

**(Boris, decision 17)** Authorization on the app's access to each store's keys. A key is reached
only by its store's id: the query says `store_id = ?`, the label refuses another store, and CloudTrail
records which store was decrypted. With two installed stores, the tests prove that one store's id
never reads, refreshes or deletes the other's keys, that a value moved into the other's row fails to
decrypt, and that an uninstall removes only its own store.

Rejected: **a request check built now**, a guard deciding which store a request belongs to: it would
guess at Task 5.2's callers and protect only a test route.

### 4.8 The deployed app

**(Boris, decision 23)** After the first deploy, Boris installs the app on both development stores
again. On his word, the Task 3.2 check run walks both stores through `getStoreAccess` with the real
key. Then CloudTrail's KMS events are read: `GenerateDataKey` at each install and `Decrypt` during
each run, each with its own store's id as the encryption context.

Rejected: **reading the rows too**: the database is reachable only from inside the network; the e2e
specs prove the columns. **The check run alone**: it does not show that each store's own label was
used.

### 4.9 Documentation and questions

**(Boris, decision 22)** A new `docs/security-architecture.md` (line 529), written in this task: the
install checks, the secrets, the key and envelope encryption, the permissions, tenant authorization
and the logs. Key-rotation behaviour (line 497) is its own section. `docs/architecture.md` gains the
key; `AGENTS.md` gains the Task 3.3 conventions; the README's teardown gains the key's 30-day wait.

Rejected: **rotation in the README and the document in Task 3.4**: 3.4 builds nothing, and rotation
needs no step. **Sections of `docs/architecture.md`**: two documents in one.

**(Boris, decision 24)** `docs/phase-3/task-3.3-questions.md` answers the line 500 investigation and
the seven general questions (lines 70–77) for KMS with envelope encryption, Boris answering one at a
time, and ends with "Why we picked what we picked".

Rejected: **a second set of seven for AWS's JavaScript SDK**: a client library, not an architecture
decision.

### 4.10 Build order

**(Boris, decision 25)** Inside out: the encryption code first, then the table, the repository, the
services, the infrastructure, the documents, the first deploy, the second deploy, the questions (§6).

Rejected: **infrastructure first**: the key would sit unused for six steps; nothing deploys earlier
either way.

## 5. The design

### 5.1 The files

```text
src/token-encryption/   token-encryption.module.ts    TokenEncryptionModule
                        token-encryption.service.ts   TokenEncryptionService, StoreTokens, EncryptedStoreTokens
                        store-token-cipher.ts         StoreTokenCipher
                        kms-data-key-client.ts        KmsDataKeyClient, DataKey, KMS_CLIENT
src/config/             env.schema.ts                 TOKEN_ENCRYPTION_KEY_ARN
src/database/schema/    store-credentials.ts          the three encrypted columns
src/database/migrations/                              §5.4
src/stores/             stores.repository.ts          installStore's encrypt step, the encrypted columns
src/installation/       installation.service.ts       installation.module.ts
src/access-tokens/      access-tokens.service.ts      access-tokens.module.ts
.env.example            TOKEN_ENCRYPTION_KEY_ARN
test/                   e2e-setup.ts   kms-data-keys.ts   fake-kms-data-key-client.ts   credentials-rows.ts
                        installation-rows.ts   installation.e2e-spec.ts   access-tokens.e2e-spec.ts
                        stores.repository.e2e-spec.ts   tenant-isolation.e2e-spec.ts
                        secret-leaks.e2e-spec.ts
infra/lib/data/         create-token-encryption-key.ts   data-stack.ts   create-data-outputs.ts
infra/lib/app/          app-stack.ts   create-task-definition.ts   resolve-app-container-environment.ts
infra/bin/app.ts        the key passed from the data stack to the app stack
docs/                   security-architecture.md   architecture.md
                        phase-2/task-2.2-design.md (the ERD and the store_credentials table)
                        phase-3/task-3.3-questions.md
README.md   AGENTS.md
package.json   package-lock.json   @aws-sdk/client-kms ^3.1182.0
```

Each source file has its unit spec beside it.

### 5.2 Encrypting and decrypting

`TokenEncryptionService.encryptStoreTokens(storeId, { accessToken, refreshToken })`:

1. `KmsDataKeyClient.generateDataKey(storeId)`: KMS `GenerateDataKey` with `KeyId` the setting's
   ARN, `KeySpec: AES_256` and `EncryptionContext: { storeId: "<id>" }`; returns
   `{ plainDataKey, encryptedDataKey }`, the second as base64.
2. Each token: 12 random bytes as the starting value; AES-256-GCM with the plain data key and the
   store id as the label; stored as base64 of starting value, then check value (16 bytes), then
   encrypted text.
3. The plain data key is overwritten with zeros, also when a step fails.
4. Returns `{ encryptedDataKey, encryptedAccessToken, encryptedRefreshToken }`.

`decryptStoreTokens(storeId, encrypted)`:

1. `KmsDataKeyClient.decryptDataKey(storeId, encryptedDataKey)`: KMS `Decrypt` with the
   `CiphertextBlob`, the same `EncryptionContext` and `KeyId` the setting's ARN.
2. Each token unpacked and decrypted with the store id as the label; AES-GCM refuses a changed
   value or another store's label.
3. The plain data key is overwritten with zeros, also when a step fails.
4. Returns `{ accessToken, refreshToken }`.

A refusal at step 1 or 2 throws `Error`: "The keys of store <id> could not be decrypted. Check the
cause: KMS failed, or a stored value was changed or copied from another store.", with the original
error as its cause (§4.5, decisions 28 and 32; the wording is decision 33).

`KMS_CLIENT` is AWS's `KMSClient`, created in `TokenEncryptionModule` with a request limit of 3
seconds and the client's own three tries (decision 29); the region comes from the task's
`AWS_REGION`.

### 5.3 The paths

- **Install.** `InstallationService` passes `installStore` the store, the credentials without tokens
  (`scopes`, `expiresAt`, `refreshTokenExpiresAt`) and the step
  `(storeId) => encryptStoreTokens(storeId, tokens)`. The repository calls it inside the
  transaction after the store row has its id, then writes the keys.
- **Read.** `getStoreAccess(storeId)` reads the row; if it is not expiring, it decrypts and returns
  `{ shopDomain, accessToken }`.
- **Refresh.** The refresh step receives the locked row, decrypts the refresh token, trades it with
  Shopify, encrypts the new pair and returns it for the repository to write. `getStoreAccess`
  returns the new access token it already holds.
- **Refused refresh.** `deleteStoreCredentials(storeId, encryptedRefreshToken)` deletes the row only
  if it still holds the refused encrypted refresh token.

Until the second deploy the encrypted columns are optional: the repository reads a row without an
encrypted data key as no row, which `getStoreAccess` answers with `StoreMustAuthorizeError`. The
first deploy's code names its columns and never the plain ones, so the second deploy can remove them
under it.

### 5.4 The migrations

First deploy:

| File | Change |
| --- | --- |
| `0010_add_store_credentials_encrypted_tokens.sql` | add the three `varchar(512)` columns, optional |
| `0011_allow_null_store_credentials_plain_tokens.sql` | `access_token`, `refresh_token` optional |
| `0012_delete_store_credentials_plain_rows.sql` | custom: delete every row |

Second deploy:

| File | Change |
| --- | --- |
| `0013_delete_store_credentials_without_encrypted_tokens.sql` | custom: delete rows the old image wrote during the first deploy |
| `0014_require_store_credentials_encrypted_tokens.sql` | the three columns required |
| `0015_drop_store_credentials_plain_tokens.sql` | remove `access_token`, `refresh_token` |

The ERD in the Task 2.2 design doc changes with each deploy; `erd.spec.ts` fails until it does.

### 5.5 Infrastructure

- **Data stack.** `createTokenEncryptionKey(scope, config)`: a symmetric KMS key with rotation every
  365 days, a pending window of 30 days, removal policy `DESTROY` (deletion scheduled when the stack
  goes), the default key policy, and the alias `alias/commerce-intelligence-<stage>/store-tokens`.
  The stack exposes it as `tokenEncryptionKey`; the output `TokenEncryptionKeyArn`.
- **App stack.** It receives the key from the data stack. `createTaskDefinition` grants the task
  role `kms:GenerateDataKey` and `kms:Decrypt` on the key, and
  `resolveAppContainerEnvironment` adds `TOKEN_ENCRYPTION_KEY_ARN`.
- **Migration stack.** No change: no setting, no grant.
- About 1 USD a month for the key, plus 0.03 USD per 10,000 calls.

### 5.6 Errors

| Case | Error | Status |
| --- | --- | --- |
| no row, or a row without an encrypted data key | `StoreMustAuthorizeError` | 409 |
| wrong label, changed value, KMS refusal | `Error` naming the store | 500 |
| KMS answer without a key | `Error` naming the store and the field | 500 |
| KMS unreachable after three tries | `Error` from AWS's client | 500 |

When decrypting, the errors of the last two rows reach the caller as the cause of the `Error` naming
the store (decision 32).

### 5.7 The check on the deployed app

1. Boris installs the app on `commerce-intelligence-dev-1` and `commerce-intelligence-dev-2`; the
   store ids are read from the `store installed` log lines.
2. On his word, the Task 3.2 check run for each store, as in the 3.2 design doc, §5.6.
3. The KMS events, read only:

```bash
aws cloudtrail lookup-events --lookup-attributes AttributeKey=EventSource,AttributeValue=kms.amazonaws.com
```

Each `GenerateDataKey` and `Decrypt` shows the app's task role and `encryptionContext.storeId`.

### 5.8 What the specs prove

- `kms-data-key-client.spec.ts`: the exact `GenerateDataKey` and `Decrypt` requests (key ARN, key
  spec, encryption context); the plain key and the base64 encrypted key returned; the plain key
  returned over KMS's own bytes, so zeroing it leaves no copy; an answer without a key refused with
  the store named.
- `token-encryption.service.spec.ts`: a round trip for both tokens; a fresh data key on every call;
  tokens copied from another store and a changed data key refused with the store named; a KMS
  failure refused with the store named and the KMS error as its cause; the plain data key zeroed,
  also after a refused decryption.
- `store-token-cipher.spec.ts`: a round trip; fresh starting values on every call; a changed value
  and another store's label refused.
- `store-credentials.spec.ts`: the columns and types of §4.4.
- `stores.repository.e2e-spec.ts`: `installStore` calls the step with the new store's id inside the
  transaction; a failing step writes nothing; a row without an encrypted data key reads as none;
  `deleteStoreCredentials` matches the encrypted refresh token.
- `installation.e2e-spec.ts`, `access-tokens.e2e-spec.ts`: the install writes encrypted values only,
  and `getStoreAccess` and the refresh return the plain token through the fake KMS client.
- `tenant-isolation.e2e-spec.ts` (line 528): with two installed stores, one store's id never reads,
  refreshes or deletes the other's keys; a value copied into the other's row fails to decrypt; an
  uninstall removes only its own store.
- `secret-leaks.e2e-spec.ts` (line 496): a failing credential write and a full install leave no plain
  token in any captured log line or answer.
- Infrastructure: the key's rotation, window, removal policy and alias; the task role's two actions
  on the key and nothing more; the setting in the app's task definition only; the migration task
  definition unchanged.

## 6. Build order

One piece at a time. Each piece: show the failing spec in chat → approval → write it → run it red →
show the implementation in chat → approval → write it → run it green → run the whole gate.

1. Branch `feat/task-3.3-secure-credentials`; this document.
2. `@aws-sdk/client-kms`; `TOKEN_ENCRYPTION_KEY_ARN` in the schema, `.env.example`,
   `test/e2e-setup.ts`.
3. `KmsDataKeyClient`.
4. `TokenEncryptionService`, `TokenEncryptionModule`.
5. The first deploy's migrations 0010–0012; the table spec; the ERD.
6. `StoresRepository` on the encrypted columns; its e2e spec.
7. `InstallationService` and `AccessTokensService`; the fake KMS client; the install and access-token
   e2e specs; `tenant-isolation.e2e-spec.ts`; `secret-leaks.e2e-spec.ts`.
8. The key in the data stack; the grant and the setting in the app stack.
9. `docs/security-architecture.md`, `docs/architecture.md`, the README, `AGENTS.md`.
10. Gate; push; the pull request; checks green; Boris merges, which deploys. Boris installs both
    stores; on his word, the check run; the CloudTrail events read (§5.7).
11. The second pull request: migrations 0013–0015; the schema, the ERD and the code without the
    optional columns; merged by Boris, deployed.
12. The questions doc, Boris answering one question at a time.

Commits happen when Boris says so.

## 7. Done when

- `npm test`, `npm run test:e2e`, `npm run typecheck`, `npm run lint`, `npm run format:check` and
  `npm run infra:check` pass.
- Every §5.8 proof is a passing test.
- Both development stores install again, the check run passes for both, and CloudTrail shows each
  store's own id on its KMS calls.
- `store_credentials` holds no plain token column after the second deploy.
- `docs/security-architecture.md`, `docs/architecture.md`, the README, `AGENTS.md` and the
  questions doc are updated.
