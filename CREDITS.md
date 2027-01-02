# Credits

Fonts, images and data used by this project, with their licences. Every asset must be listed here before it is committed.

## Exercise figures

`public/figures/model/`, `public/figures/**/*.webp`, including the muscle map in `public/figures/muscles/`, and `design/directions/assets/*.webp`

Muscle anatomy adapted from BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International (https://creativecommons.org/licenses/by/4.0/). Changes: posed, simplified, recoloured and rendered; abdominals and lats modelled separately. Body base: MakeHuman (CC0).

## Food data

`prisma/data/foods.txt`

Nutrient values from [FoodData Central](https://fdc.nal.usda.gov/), U.S. Department of Agriculture, Agricultural Research Service (SR Legacy, April 2018, and Foundation Foods, October 2026). Public domain (CC0 1.0). Each food names its record. Foods marked `est:` have no suitable record and are our own estimates, with the basis given beside them. All values are estimates: real foods vary by brand, season and cooking.

## Strength data and studies

`src/features/ranks/config.ts`

This page uses data from the OpenPowerlifting project, https://www.openpowerlifting.org. You may download a copy of the data at https://data.openpowerlifting.org. The data is in the public domain. Only percentiles worked out from it are in this repository, and `scripts/rank-percentiles.mjs` repeats them. No names or single results are included.

Facts from these studies and standards, with no text or tables copied. Numbers marked as ours in that file are our own estimates.

- [Marković and Sekulić 2006, Modeling the influence of body size on weightlifting and powerlifting performance](https://pubmed.ncbi.nlm.nih.gov/17058532/). Abstract read, fact cited. Men's powerlifting results follow body weight to the power of about two thirds.
- [Montenegro and others 2026, An allometric large-scale analysis of elite powerlifting](https://pubmed.ncbi.nlm.nih.gov/42422363/). Abstract read, fact cited. Found lower powers, 0.55 for men and 0.50 for women, so two thirds slightly favours lighter people.
- [Nuzzo and others 2024, Maximal number of repetitions at percentages of the one repetition maximum](https://pmc.ncbi.nlm.nih.gov/articles/PMC10933212/). CC BY 4.0. People differ more as reps rise (spread of 2.5 reps at 80%, 4.4 at 60%), and the relation is similar for both sexes.
- [Nuzzo and Pinto 2025, Sex differences in upper- and lower-limb muscle strength](https://pmc.ncbi.nlm.nih.gov/articles/PMC11971925/). CC BY-NC-ND, facts cited. Women have about 50 to 60% of men's upper-body strength and 60 to 70% of lower-body strength.
- [Johnson and others 2009, Relationship of lat-pull repetitions and pull-ups](https://pubmed.ncbi.nlm.nih.gov/19387371/). Abstract read, facts cited. Best single pull-up with added weight: 1.16 times body weight in college men, 0.73 in women. Lat pulldown: 0.93 and 0.55.
- [Wurm and others, Kinetic analysis of several variations of push-ups](https://ojs.ub.uni-konstanz.de/cpa/article/view/4457/4146). Read, facts cited. Share of body weight on the hands: 0.64 in a push-up, 0.49 on the knees, 0.41 to 0.55 with hands raised, 0.70 to 0.74 with feet raised.
- [Mier and others 2014, Differences between men and women in percentage of body weight supported during push-up exercise](https://digitalcommons.wku.edu/ijes/vol7/iss2/7). Abstract page read, facts cited. Share of body weight on the hands, held still: 67.0% for men and 65.1% for women at the top, 74.6 and 70.3% at the bottom. Highest push while moving: 97.7 and 80.0%.
- [US Army, Army Fitness Test scoring scales, June 2025](https://www.army.mil/e2/downloads/rv7/aft/AFT_Scoring_Scales_250601.pdf). US government work. Hand-release push-ups for the same points at age 22 to 26: 61 and 50, 49 and 34 for men and women.
- [Strand and others 2014, Norms for an isometric muscle endurance test](https://pmc.ncbi.nlm.nih.gov/articles/PMC4096102/). CC BY 3.0. Plank times of 471 students: 10th, 50th and 90th of 100 are 62, 110 and 201 s for men, and 35, 72 and 142 s for women.
- [Hébert-Losier and others 2017, normative values for the standing heel-rise test](https://pubmed.ncbi.nlm.nih.gov/28886865/). Abstract read, facts cited. Single-leg heel raises: middle value 24 for men and 21 for women.
- [Uchida and others 2016, Thera-Band elastic band tension](https://pmc.ncbi.nlm.nih.gov/articles/PMC4868225/). CC BY-NC-ND, facts cited. Measured tension at double length was 10 to 42% below the maker's numbers.
- [Steele and others 2023, Long-term time-course of strength adaptation](https://pubmed.ncbi.nlm.nih.gov/35591809/). Abstract read, facts cited. 14,690 people training once a week gained about 30 to 50% in the first year and little after 1 to 2 years.
- [McMaster and others 2013, development, retention and decay rates of strength](https://pubmed.ncbi.nlm.nih.gov/23529287/). Abstract read, facts cited. In elite rugby and American football players, strength holds for about 3 weeks without training and falls faster after 5 to 16 weeks.

## Fonts

All under the SIL Open Font License 1.1. The full licence of each is beside the font file, in `src/app/fonts/` for the app (Instrument Sans) and `design/directions/assets/` for the studies.

- Schibsted Grotesk
- Sofia Sans and Sofia Sans Extra Condensed
- Saira
- Geist
- Instrument Sans
- Jost
