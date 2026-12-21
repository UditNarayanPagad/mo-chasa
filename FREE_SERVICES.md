# Sources and operating limits

Mo Chasa requires no paid subscriptions or API keys for the current local features.

## Hosted services

See [VERCEL.md](VERCEL.md) for the separate cloud option. It needs project credentials, a suitable hosting plan, database and image storage allowances and a configured email sender for general registration. Review [Vercel limits](https://vercel.com/docs/limits), [Hobby eligibility](https://vercel.com/docs/plans/hobby) and [Supabase plans](https://supabase.com/pricing) before use. No paid services are provisioned automatically.

## Weather

The application uses [MET Norway Locationforecast 2.0](https://api.met.no/weatherapi/locationforecast/2.0/documentation). The provider’s official [guide](https://github.com/metno/weatherapi-docs/blob/master/doc/locationforecast/HowTO.md), [terms](https://github.com/metno/weatherapi-docs/blob/master/doc/TermsOfService.md), [data model](https://github.com/metno/weatherapi-docs/blob/master/doc/locationforecast/datamodel.md) and [licence](https://github.com/metno/weatherapi-docs/blob/master/doc/License.md) were reviewed via its documentation repository. Forecasts are derived from MET Norway data under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). There is no service guarantee. The global model estimates weather over a region. It cannot substitute for a sensor in a field or official warnings.

Allow outbound HTTPS to api.met.no on the server. For a live smoke check, open Weather, select Bhubaneswar, check the issue time, seven IST dates and next 24 hours, and repeat with another town. GET /api/weather?lat=20.272&lon=85.834 should return 200 with time series. A 503 means the server could not obtain a usable forecast. A 429 means requests should pause. The current cloud configuration allows api.met.no. Live forecasts for Bhubaneswar and Cuttack passed after the policy change.

The server uses an identifying User-Agent, forecast expiry, conditional requests, a bounded memory cache and throttling. Before release, ensure the User-Agent provides a reachable project contact, use a shared cache if scaling and keep total requests below the provider’s 20 requests/second threshold. The optional low-volume direct mode uses a simple browser GET on that screen after consent. It discloses the user's IP, website origin and selected coordinates to MET Norway, which logs requests in Norway. Turn off direct mode for high-volume deployments. A city choice and up to six city forecasts persist in browser storage. GPS requires explicit permission and rounds coordinates to two decimals. GPS results are not written to the app's browser storage.

The offline directory is an India-only extract from [cities.json 1.1.67](https://github.com/lutangar/cities.json), sourced from [GeoNames](https://www.geonames.org/), CC BY 4.0. Names were simplified, states joined, coordinates rounded to three decimals and Odisha sorted first. Names and state boundaries may vary. Use GPS for places outside the list.

## Public information

Scheme, warning and market portals are links for manual checking. There is no automated official alert, deadline, beneficiary or market price feed. Some official pages could not be checked. Revalidate portal addresses and dataset-specific licences before publication. The [AGMARKNET mandi resource](https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi) is linked for manual access. Review its [terms](https://www.data.gov.in/terms-of-use) and [GODL India](https://www.data.gov.in/Godl) before importing a file. The importer is intended only for verified, licensed AGMARKNET records in rupees per quintal. No data.gov.in API credential is bundled. The local price notebook stores trader quotations in the current browser. Published market entries come from shop administrators. Confirm the date, unit and source.

## Images and speech

Three optimized WebP sheets include 36 generated illustrative tiles. They do not represent verified product packaging, stock or officials. Browser voices vary by system. Speech recognition can send audio to a browser provider with consent.

## Dashboard assets

The new paddy-field illustration is AI-generated. The hills graphic is an original SVG. Inter, Noto Sans Oriya and Noto Sans Devanagari are self-hosted variable font subsets from Fontsource, licensed under the SIL Open Font License. The original licence texts are in public/fonts. No remote font or image request is needed.
