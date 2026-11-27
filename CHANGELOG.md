## [1.9.1](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.9.0...v1.9.1) (2026-11-27)

### :fire: General Fixes and Stability Improvements

* **release:** strip issue references from the what's new text ([b96f864](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/b96f864f0b4e352939d7eb438f594ecae1a3b9fd))

### :computer: Tests

* **report:** wait for the new password of the second account ([32ee27e](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/32ee27e11ef0d1de62deeb89ea0762dfdec97d22))

## [1.9.0](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.8.0...v1.9.0) (2026-11-26)

### :sparkles: Features

* **export:** add an encrypted export and import with a passphrase ([29bb83c](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/29bb83cc3b945f98aae3af0df412c7989b393325))
* **firefox:** build a Firefox variant of the extension ([ba7ec6a](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/ba7ec6a1f028c42c516d819498d785a47f8ee91f))
* **generator:** add generator options and a strength indicator like the report ([5d0c85e](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/5d0c85ed2f4969eee3b3a2ab0da9938d18e9c70d))
* **generator:** fill the strength bar with a red to green gradient ([6c464b5](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/6c464b55149b4657c552b163aae280987a8667a7))
* **import:** import logins from Bitwarden and KeePass CSV files ([177932c](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/177932cf3d6f636860f9b605f04ba485ac9f66b9))
* **report:** generate and save a new password from the report ([47e6c1c](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/47e6c1cb9a95a7389c8773b1f35fe6db9c125eee)), closes [#64](https://git.afteroot.info/main/programming/javascript/vaultcreds/issues/64)
* **save:** offer to update a changed password ([a9e855c](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/a9e855ca688028fe896146c2e52e19dca282a037)), closes [#63](https://git.afteroot.info/main/programming/javascript/vaultcreds/issues/63)

### :fire: General Fixes and Stability Improvements

* **autofill:** render the quick fill list in a closed shadow root ([7553325](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/755332520acb3cb8b0de0b5bf9e682dd633cc398)), closes [#65](https://git.afteroot.info/main/programming/javascript/vaultcreds/issues/65)
* **firefox:** do not use the report address as the extension id ([dcc2b98](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/dcc2b985e35e26dcb16eb5b75bc03b16afca2f8c))
* **import:** restore the status element of the CSV import ([27de0c1](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/27de0c1d79aa971a44c7dbc6806649a944e699ef)), closes [#import-status](https://git.afteroot.info/main/programming/javascript/vaultcreds/issues/import-status)
* **notify:** show notification text as text, not HTML ([f6662b3](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/f6662b3ba1e743cd75e12b2c9f768e07283adb3d))
* **options:** do not answer messages meant for other pages ([362ace7](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/362ace7e4fa7f4d8c85460abf85a9057d8136303))
* **popup:** close the popup only when the page has the fill message ([9f620d8](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/9f620d82b89023838e9a39e690cc92f3562acf89))
* **report:** make the generate button compact in the report rows ([3aebbf4](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/3aebbf49c185fb552e987b89f1a81bc81021a954))
* **report:** use native output and fieldset instead of ARIA roles ([5bac648](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/5bac6480e6fe4cbfcfd0688ee7b000eb9f3979f8))
* **save:** save a new account only when the token may write it ([2576baf](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/2576baf161215028abd9f46ecd4a8a1f85db7b3c)), closes [#72](https://git.afteroot.info/main/programming/javascript/vaultcreds/issues/72)
* **sonar:** add rel="noopener noreferrer" to the about page links ([a9d29b3](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/a9d29b3df565955a50eba16d3b977b397f53b9f4))
* **sonar:** add the lang attribute to the popup page ([723cc0a](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/723cc0acb796814f4d560def34197800d72d935c))
* **sonar:** give the report headings a text in the markup ([0d84b07](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/0d84b0733abf0edc60f8d4b84dffc09da6ed5dad))
* **sonar:** give the settings toggles a text label ([7eb180e](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/7eb180e01cde709506ff1087f2b5e8ae5f837769))
* **sonar:** remove commented-out code from the about page ([b0b1d6f](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/b0b1d6f6cb6eabe84c9c7d700e1076439a1d4c3d))
* **sonar:** use native elements instead of ARIA roles ([da23fa9](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/da23fa95a296deeb3beadc27209ecd8f33123c01))

### :tada: CI/CD

* cache npm downloads in lint and test jobs ([93dfc4a](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/93dfc4ad7ee8f7f63ac170727a5b47b97feb6116))
* **firefox:** run the Firefox checks in a test-firefox job ([ee92b96](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/ee92b965865fbe91330203cdba47bdb21f5776d6))
* **sonar:** analyse the extension and the tests in SonarQube ([5accccb](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/5accccbd6a61b3a86e1aa5a83670fba7cc86f282))
* **sonar:** list only the reports of the parallel test parts ([0088c01](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/0088c018867e7ab35b237cb11be675c924ff974d))
* **test:** run the browser tests in the pipeline ([2c8a480](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/2c8a48093b7224528137d047268d180ec3ac7ddb))
* **test:** split the browser tests over 4 parallel jobs ([5d75bcc](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/5d75bcc63b5ed77b569b8094369a93349c7bbc9b))
* **test:** split the browser tests over 5 parallel jobs ([a680f09](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/a680f096e8f0318cbd36e8847d0e9915bfda9cad))
* **update ci image:** Update mcr.microsoft.com/playwright Docker tag to v1.65.1 ([5c2e5cd](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/5c2e5cd5394f3bce36cc6faa9ae3fd0c94a1e604))

### :computer: Tests

* **autofill:** look into the quick fill list in a closed shadow root ([658dfdb](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/658dfdb7680c97a20981db4d35ef3613df5df607))
* **browser:** drop the coverage, skip the tests when nothing relevant changed ([ddb4292](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/ddb4292c02ff72fdd13a04606fb5beb91084c704))
* **browser:** move the browser tests into the repository ([eddf6ad](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/eddf6ad1834dd66015b7538565e7d85241aac903))
* **browser:** report the test results and the code coverage ([354653b](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/354653b0a89e929a1a15f8a2ebac4db04ffdcb15))
* **export:** cover the encrypted export and import ([3bb39c6](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/3bb39c62bd6c7d1732aee5e90f5382e753ca28d6))
* **firefox:** check the manifest and the main flows in a real Firefox ([8377226](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/837722626ee77f48a0b3c5f1461b6b7a378af0a8))
* **generator:** cover the generator options and the indicator ([e05f5cf](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/e05f5cf52f905f3ecd14de5f16f8540cb5e7e9fc))
* **generator:** cover the gradient of the strength bar ([e0b0111](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/e0b01111b87784568d1bbe3bf1062e4f7e0288f7))
* **import:** check the Bitwarden and KeePass import ([773b976](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/773b976a012a37f7b1a28851c6a588502a0268ce))
* **release:** check the packages and the upload to the store ([675ca7b](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/675ca7bf1e2be5ecde28e3c716b0cde23638a8ee))
* **release:** check the sending to addons.mozilla.org ([212d315](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/212d315c21b5634987a5cf9e05734357885c0d3b))
* **save:** expect no offer for a new account without the right ([80c791a](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/80c791a9e30983e4c4b32ba3b5b54fa3701a0fc5)), closes [#72](https://git.afteroot.info/main/programming/javascript/vaultcreds/issues/72)
* **sonar:** check that links to a new tab have rel ([b59bf26](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/b59bf265d97e0f3dc52bcf73c081f2e36168d346))

### :book: Documentation

* **readme:** describe the encrypted export and the passphrase ([bd9a1df](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/bd9a1dfebb07475093f39a0f2f236c3677a8252b))
* **readme:** describe the Firefox variant and its tests ([26f936a](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/26f936ade4dfc7822a707566108747a7726d8ad1))
* **readme:** describe the generator options ([82015fc](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/82015fcdd63b4c260538396a3c917d3c88fabfd4))
* **readme:** describe the import from Bitwarden and KeePass ([be343ec](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/be343eca82bc81fd971dd26c5ea0217313146ff7))
* **readme:** describe the release steps ([f64ebf8](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/f64ebf8e6d66e406223203158f43f5c45809a330))
* **readme:** describe the sending to addons.mozilla.org ([2cf51af](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/2cf51afe04d71748bdfcbf5d322f0e9cca804957))
* **readme:** link the extension page on Firefox Add-ons ([1e1497c](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/1e1497c1e879bc8e91f7f43e3d239ff2b4244598))
* **readme:** mention Save New Secret in the write-right rule ([8957fac](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/8957fac7e0f315c055ba1fbc9ca2321ed05083c7))
* **readme:** mention the closed shadow root of the quick fill list ([e73d0ec](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/e73d0ec5be0a2612e6a1ca091cc313ad8fb27fbd))
* **testing:** restore the tables of the testing README ([7897f72](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/7897f7294e4954750cba4ebddd05be05e9eb233a))

## [1.8.0](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.7.0...v1.8.0) (2026-11-08)

### :sparkles: Features

* **a11y:** add keyboard navigation to the popup and quick fill list ([309b4c6](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/309b4c677453a2d8a34abc0d8ace1e654b9793ac))
* **autofill:** list accounts when a login field is focused ([59e5b73](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/59e5b731e732bd71b4caf9a5a20118059e0e837a))
* **autofill:** reopen the list on a click in a focused field ([c5ecc99](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/c5ecc99112ca3f2a347f99a594b5c3eeeead5a92))
* **autofill:** show a short notice after a fill ([9f8cc05](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/9f8cc056bf9f19f8b034523a8cd5d1f7e623051e))
* **folders:** explain why a selected folder returns nothing ([64993bc](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/64993bcca8f086d42a573ee7a3a0d5d2eb52fc5e))
* **folders:** show folder warnings in amber ([fc2c964](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/fc2c9642aa3eda0f7528e6b47c45ccd1662be31b))
* **report:** link entries to their secret in the Vault UI ([642aa96](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/642aa967aedc37ef161fb9f2d4c0c70ef398f009))
* **report:** report weak and reused passwords in selected folders ([7820e72](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/7820e721473ab1db414b1f9ab544ae11dc18ca76))
* **settings:** group settings into an accordion ([54b843a](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/54b843a49006bb9c1629859f8f9ffdb37de402a5))
* **updates:** show what's new after a minor or major update ([09529d7](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/09529d7103bf9003c0def3be86adf9141cd8c237))

### :fire: General Fixes and Stability Improvements

* **dev:** repair the dev environment script ([1d6a207](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/1d6a207482c1e8d8397ad5708c5829ca4d22fc4e))
* **popup:** mark the default folder as not checked in the save form ([e2e476f](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/e2e476fa9b675b09d2b64a59e29bca6fa97e7abf))
* **popup:** show the account count on a white badge ([67521d9](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/67521d92af854b47c87be444d99952c0fdca68f5))
* **quickfill:** follow the dark theme in the dropdown ([92de72d](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/92de72dcc2fead7442054836f76c858ee48c20db))
* **quickfill:** offer the icon on a split login when locked ([2663dc4](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/2663dc48e0248062af12e75f695022d22fb3c60f))
* **quickfill:** open the popup from the locked message ([94c5a66](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/94c5a665144adea38c660133dd490d9d9381864a))
* **secrets:** keep secret folders in one form everywhere ([dee4f03](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/dee4f03852515b60219e29e820b2c553fef59e8c))
* **security:** give the lock badge its own colour ([fae1849](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/fae184980bab2aa715759ef7c47850cac70e5d76))
* **security:** keep the credentials badge blue after a restart ([214c136](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/214c13673e5cce4c3bf09f45bac6c66c182a63ee))
* **security:** keep the lock badge in sync with the PIN lock state ([ce24526](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/ce2452631e52200a4781e41afa4e38b403c824c6))
* **security:** show the lock badge without a background ([9ba69f2](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/9ba69f2c6f0df85c5d0a793426444181888d687b))
* **security:** show the time left before the auto lock ([48b11ff](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/48b11ff80012c23575cb421444043b40fe5b8184))
* **security:** use a dark background for the lock badge ([e6ed621](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/e6ed6216be81cf13a939dfae093858daa6232be7))
* **settings:** enlarge the saved notice text ([9c351fb](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/9c351fbb6d9466e23e07c3324a9e957d4b8c4454))
* **settings:** lower the saved notice from the top edge ([31680b3](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/31680b3525ae8042f9fb77fe42c6eedcbd8df9c7))
* **settings:** reset the default save path when its folder is unchecked ([3b65ff9](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/3b65ff9860511b2fc41a8b7a268d87b42add228f))
* **settings:** show the saved notice below the header ([5176dab](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/5176dabc8deaca370d27ad32de2ae94ec03945fb))
* **token:** warn when the token renewal fails ([1149ee2](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/1149ee27128fb552dd589bd9341c93a9bfd7a5ce))
* **updates:** show the update banner in green ([580c767](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/580c7673d17e32ff6cc9819c7f16bdc6e43d868b))

### :book: Documentation

* **policies:** drop the KV v1 doc and update the KV v2 one ([37a33ce](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/37a33ceb479fabc3a5787812c42981bf0dd640c2))
* **readme:** describe the password check and match the README to the code ([30fab1e](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/30fab1e80350c8e7cc1cd78f4cf1e6402fdf5de6))

## [1.7.0](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.6.3...v1.7.0) (2026-11-07)

### :sparkles: Features

* **about:** send bug reports by email ([4070503](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/4070503a3af88f12b3890b25126d57824fc48ec8))
* **auth:** log in with a user-provided periodic Vault token ([225a656](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/225a6566e2a4b9f66420722bcc091b2d6b96105a))
* **autofill:** follow a split login with the password when auto login is on ([ed12720](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/ed127208a726d6165a8759f609851b3a03bd1ad9))
* **autofill:** list the last used secret first for each site ([a4b04a9](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/a4b04a9175fbdef5388972044bfe3dc2711bef90))
* **autofill:** offer quick fill on split login forms ([cc6b1c9](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/cc6b1c95905e7ab671c7f182e3c395766436135a))
* **popup:** filter the secret list on the client and highlight matches ([d9d8644](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/d9d8644ccd69e071e87e7084f2a815c83e140db2))
* **security:** add an optional PIN that locks the extension ([d5ab0e0](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/d5ab0e0ee052bf2e4a5653d704057f4ec3495545))
* **security:** lock the extension after 10 seconds by default ([c49b987](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/c49b987f388e6d0bba782307c38281b33d47091e))
* **security:** lock the extension after 2 minutes by default ([6e15cc3](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/6e15cc3b7a74102e278104ef8ebec62166449705))
* **security:** set the PIN unlock time in seconds and lock an open popup ([4de4fe3](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/4de4fe3d5a249d8a824b2681db75b144f5eaab53))
* **settings:** choose the default save path from the checked paths ([859ff24](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/859ff24279ee339fdff6f8d9d38d9dc504e31adf))

### :fire: General Fixes and Stability Improvements

* **auth:** do not revoke a user-provided token on logout ([0e3ea5a](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/0e3ea5a3e5a15bdcc68cd058ca3419bbc53cbbc7))
* **autofill:** detect Google sign-in field and press Next on split logins ([4ae4fa8](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/4ae4fa806515389a810da6c3f64d3207f1d0274d))
* **autofill:** honour auto login on the icon and prefer the Next button ([ae5af20](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/ae5af20a22e9e59bebfcf12352afdf9bf100da8a))
* **autofill:** run auto login on a password-only step ([7065ec1](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/7065ec1d739e6ea18c4476ec8b1bc5a1dce14e2b))

### :rocket: Style

* **popup:** keep the CRLF line endings of popup.html ([4151685](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/4151685d2bd64736203b689e026d146ecf58015d))

## [1.6.3](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.6.2...v1.6.3) (2026-11-06)

### :fire: General Fixes and Stability Improvements

* **auth:** send the token header when revoking the token on logout ([9c22c4e](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/9c22c4e992f3f9be7c4f1c75755d23b5d4ac1512))
* **banner:** pause the save banner timeout while the user interacts with it ([d30b32b](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/d30b32b400651fc499649d3c201a8e153571973e)), closes [#28](https://git.afteroot.info/main/programming/javascript/vaultcreds/issues/28)
* **lint:** resolve ESLint findings in the extension scripts ([5ec06f9](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/5ec06f916b3bfbb37f9afe561315544f2215665e)), closes [#19](https://git.afteroot.info/main/programming/javascript/vaultcreds/issues/19)
* **popup:** do not arm the inactivity timer before its timeout is loaded ([c74ebc1](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/c74ebc197e6ee6440e4e4852e965b89383b9198c)), closes [#27](https://git.afteroot.info/main/programming/javascript/vaultcreds/issues/27)
* **popup:** keep the no matching key hint on tabs without URL access ([b3221c3](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/b3221c33a34504a7f27e9358943db020f6d2ae6e))
* **popup:** treat secret paths with and without trailing slash as one ([3587895](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/3587895908e9fd0c044045b9d5cc257c9254a25f))
* **release:** detect the branch via env-ci so release:dry works locally ([3c75e12](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/3c75e12b2899dc8ecf08eb1e4c53ac38ff75cbf6)), closes [#18](https://git.afteroot.info/main/programming/javascript/vaultcreds/issues/18)
* **security:** keep the password-login token in storage.session ([b052ee3](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/b052ee37e2fe684ed4fbb37b0865579dbb704189))
* **web-login:** do not announce an async response that is never sent ([01ec6f2](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/01ec6f240c2e52f8e0ce7f1a6e7351b02d2ba9a5)), closes [#29](https://git.afteroot.info/main/programming/javascript/vaultcreds/issues/29)

### :zap: Refactoring of code

* **manifest:** drop unused permissions and web accessible resources ([4649e52](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/4649e528c31871783d0b4b1a5ff906986e2152bd)), closes [#23](https://git.afteroot.info/main/programming/javascript/vaultcreds/issues/23)

### :tada: CI/CD

* **lint:** give the lint job its own minimal setup ([80a7ee3](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/80a7ee35c0ffdbfc6d9aa46232b1733cbe57de8f)), closes [#19](https://git.afteroot.info/main/programming/javascript/vaultcreds/issues/19)
* **lint:** run npm run lint in merge request pipelines ([a4b0446](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/a4b04466f81b3f7c7d9b4a8ebd40385f799b14b0)), closes [#19](https://git.afteroot.info/main/programming/javascript/vaultcreds/issues/19)

## [1.6.2](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.6.1...v1.6.2) (2026-11-05)

### :fire: General Fixes and Stability Improvements

* **content:** isolate save banner in a shadow root and show it once ([099b088](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/099b08819c4357239a79222ee080873fbbb6b414)), closes [#25](https://git.afteroot.info/main/programming/javascript/vaultcreds/issues/25)
* **deps:** update lockfile to resolve npm audit findings ([75e7757](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/75e77575197df9a913c5620bf0fb49f96f58bc2e)), closes [#20](https://git.afteroot.info/main/programming/javascript/vaultcreds/issues/20)
* **release:** create one release commit that includes the bumped manifest ([5038b75](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/5038b75624d6655d0f06712f11c142aabd2aae2a)), closes [#16](https://git.afteroot.info/main/programming/javascript/vaultcreds/issues/16) [#17](https://git.afteroot.info/main/programming/javascript/vaultcreds/issues/17)
* **security:** build content script UI without untrusted innerHTML ([7046ff0](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/7046ff0b9fbbb9e57e29382f34ae5b793ebc22a4)), closes [#21](https://git.afteroot.info/main/programming/javascript/vaultcreds/issues/21)

### :tada: CI/CD

* **release:** link the release to a milestone via the release_milestone job input ([6395e8a](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/6395e8a0ef587185e63639df7648c74ab6eee32f)), closes [#26](https://git.afteroot.info/main/programming/javascript/vaultcreds/issues/26)

## [1.6.1](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.6.0...v1.6.1) (2026-10-30)

### :fire: General Fixes and Stability Improvements

* **release:** move semantic-release-chrome to last publish step [skip ci] ([71bccdd](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/71bccdd6dd15c38546aec9a27048e6f8e82b3155))

## [1.6.0](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.5.5...v1.6.0) (2026-10-02)

### :sparkles: Features

* add tabs permission ([8a74b42](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/8a74b42ff4382648260b69adafb2b9775a33170b))
* add theme support ([9eab972](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/9eab97283bf5a207d0b5a8b8da929c6ea17bdee7))
* **auth:** add Web Login button to options page ([848a6b4](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/848a6b4b0b6e1ea79035b0c756d50e563ff4ce94))
* **auth:** implement Web Login functionality ([5fefb58](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/5fefb5865e68ceccbe8204dafc1fb602d22ff59c))
* **ui:** add About page with version and useful links ([95be7d7](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/95be7d740e32c1a1bffc638bc80e54d675197d43))

### :fire: General Fixes and Stability Improvements

* add web login handling ([1398dcc](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/1398dccab73a33335c0e3fd1f9f07fbf96cac660))
* **auth:** add URL validation to webLoginClick ([69391d9](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/69391d9f00600deafe27aa2faacc8621df7a8d78))
* **auth:** fix web login bugs in background and popup scripts ([6418e2c](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/6418e2cb7eba860c21389d59d870f9605c3b46ec))
* **auth:** improve Web Login token detection logic ([55a8fe9](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/55a8fe90a9ffc3b485508886558bc43fc61b50d4))
* **auth:** improve Web Login with working implementation ([0bcfade](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/0bcfade0e948a59dc09a5bbccb439f6d9043028b))
* **docs:** correct docker commands for stopping dev environment ([83f0618](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/83f061851c4f0de4cfb15c2cad37e85556aba86d))
* **manifest:** fix icon paths, remove missing content.css, add common.js to content_scripts ([cb9dc0e](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/cb9dc0edd8a8b8bbc39a6dc4b8e007cdae8318c8))
* **popup:** prevent double slashes in Vault API URLs ([3073fea](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/3073fea1aa72f88d1cb67e4bb0d4650e20ea34c4))
* **popup:** resolve leftover conflict marker in getCredentials error ([ff07679](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/ff076790d05a12e3fd513a6b5bd138b9ded718cb))
* **release:** remove duplicate @semantic-release/git plugin causing double commits ([515db65](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/515db65a5e768c6aa6c5eb12057aa4d10b592fbf))
* updating urlPath and error handling ([f68406f](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/f68406fb35e8e4a8cd173b3324272fddd43f0f5c))
* **url:** strip trailing slashes from vault URLs and store paths ([e24e57e](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/e24e57e0751558461dd29b58d96e9c2395930b40))

### :zap: Refactoring of code

* simplify auth and secrets handling ([94d3acc](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/94d3acc4bde0669f87de6c1ed0a347f6bf77da85))
* simplify error handling ([e4b0fb0](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/e4b0fb015d8cfce32f5f5550897301a2a55b7c9c))
* simplify handleFetchedToken ([6762d33](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/6762d3376236cacbeffb8beec94bfa523d906c43))

### :gift: Performance Improvements

* remove release job from pipeline ([7a413b2](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/7a413b2edf649b5b247191c4caeb259fbf2a1aba))
* remove tab after login ([3e2c830](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/3e2c8303bc2601df94c5227173f1eca1a11a9fc7))
* trigger commit ([33f35a1](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/33f35a112d23176bd5a1170be16d9bbe2d9e5ee7))
* trigger commit ([0a3de2a](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/0a3de2adac211cebaaed3d2472e82ea37a77a68f))
* update logout badge ([cad17f0](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/cad17f0e936a60c34d1fda19794b4e489c9811e0))

### :tada: CI/CD

* **gitlab-ci:** enable release flag in CI ([767633b](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/767633b764278ec76db9fc83329d9dab59fb0ce9))

### :book: Documentation

* **changelog:** remove 1.6.0 release notes from changelog ([1201a21](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/1201a21fcba16fdbb63e6cb5cff958e19f277273))
* **readme:** add visual status indicators feature description ([cdeb3a3](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/cdeb3a32b212d30f55f7e6d436f9d1877886b0b5))
* **readme:** add Web Login authentication method documentation ([fd49fdb](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/fd49fdb2bb9351827b5ca3d1a5d40ef1414b0ee8))

## [1.5.5](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.5.4...v1.5.5) (2026-09-14)

### :fire: General Fixes and Stability Improvements

* **about:** remove dead theme.js script reference ([087974f](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/087974f12e863c970cf3e4a8cf70175c53e29745))

## [1.5.4](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.5.3...v1.5.4) (2026-08-05)

### :fire: General Fixes and Stability Improvements

* improve saveCredentials error handling and reporting ([8d69d1c](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/8d69d1caecf68a06c8819761f0169944ea6066e8))
* use chrome.tabs.sendMessage for credential save feedback ([c27db6d](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/c27db6d3643168f632397313e24ca76aa75e6729))

## [1.5.3](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.5.2...v1.5.3) (2026-06-07)

### :fire: General Fixes and Stability Improvements

* removing trailing slashes ([921d556](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/921d5566d2ab78ad47ba30267931c09c2831db6e))

## [1.5.2](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.5.1...v1.5.2) (2026-05-23)

### :rocket: Style

* **about box:** add hover effect [skip ci] ([a74a4c8](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/a74a4c874e09402dc9b7607a6a32d3088481b4a5))
* **about box:** update about page styles [skip ci] ([189454a](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/189454a99e8bd499ac89c9f835a66cb02ee37f37))

## [1.5.1](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.5.0...v1.5.1) (2026-04-29)

### :fire: General Fixes and Stability Improvements

* update styles and get token from vault [skip ci] ([6e74f88](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/6e74f88d2e26ec49115998e2924c2af7b6d46f8c))

### :gift: Performance Improvements

* added about page ([ec44710](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/ec4471057205f94433b3f20b37f65b2c362b5c58))

## [1.5.0](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.4.3...v1.5.0) (2026-04-24)

### :sparkles: Features

* add CSV import functionality ([06c2395](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/06c23958989db601a10b6a55f0e5c51da96ce793))

## [1.4.3](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.4.2...v1.4.3) (2026-04-17)

### :fire: General Fixes and Stability Improvements

* **.releaserc:** update assets ([ee5c179](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/ee5c179f95b4153311b0469e1e26daa54895322f))

## [1.4.2](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.4.1...v1.4.2) (2026-04-17)

### :tada: CI/CD

* update configs ([9181213](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/9181213a6ea66c588df7113d793775e9ea0336e8))

## [1.4.1](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.4.0...v1.4.1) (2026-03-30)

## [1.4.0](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.3.0...v1.4.0) (2026-03-30)

### :sparkles: Features

* added dark theme ([e7fe9d4](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/e7fe9d453fbb3173b52aea4f00911a40cbd7398e))

## [1.3.0](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.2.0...v1.3.0) (2026-03-21)

### :sparkles: Features

* **content:** add quick fill icon for password fields ([4f20e92](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/4f20e922ca1936d40005779cba7aa9f93c4c05b3))

## [1.2.0](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.1.0...v1.2.0) (2026-03-20)

### :sparkles: Features

* enhance visual feedback on input fields after autofill ([1308eed](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/1308eed8cded04e3f84d1575282ffa4ec9e37048))

## [1.1.0](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.0.2...v1.1.0) (2026-03-20)

### :sparkles: Features

* add new icons and update manifest for version 2.4.0 ([e0bf170](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/e0bf1702020166d93e43a508753372dc7d32f9f5))

## [1.0.2](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.0.1...v1.0.2) (2026-03-20)

## [1.0.1](https://git.afteroot.info/main/programming/javascript/vaultcreds/compare/v1.0.0...v1.0.1) (2026-03-20)

## 1.0.0 (2026-03-20)

### :sparkles: Features

* add auto-login checkbox with save state ([22c15c5](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/22c15c51921d546c5699e8da033b30aa64e8045a))
* add auto-login feature ([cf64777](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/cf64777caa923ce24839429d976b013f67110474))
* add ci/cd ([f4cc7ed](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/f4cc7edf27cf4c140f43108a7ada3718dcd7c646))
* add inactivity timer ([9abfc70](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/9abfc70d898a1a1824dd6bc5aed64ffc1f079372))
* add password strength indicator ([478d69e](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/478d69e9d7560da052e4c9ab057f18988199085b))
* create secret via popup ([9d8e56b](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/9d8e56b600f88676c70e937923d5422d9f7ab273))
* save password after login with modal ([4c4e50d](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/4c4e50df44a7ed83292b885258e0a245caf4dab4))

### :fire: Bug Fixing

* updating brackets ([744e784](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/744e78450bafc840b2a8c9d133074c495f3f2c54))

### :zap: Refactoring of code

* comment out unused fillForm function and its invocation ([e0843c9](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/e0843c9d9e99672bb8078ff995301f6739bb2c57))
* remove blank lines ([1d829c2](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/1d829c209c83ddf646dc08b12fb7b739930172d6))
* replace auth input with buttons ([76260b9](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/76260b92f8cf4a38fbdfea2d8156fc851c68d5bd))

### :rocket: Style

* remove newline ([8798962](https://git.afteroot.info/main/programming/javascript/vaultcreds/commit/879896248126c6a70c8ef899281581fb6a280948))
