/* Bloom: Learn reads written outside the knowledge base, because they carry links. The text is local, so it reads offline; the links need a connection. */
(function () {
  'use strict';
  const B = (window.Bloom = window.Bloom || {});
  const { html } = B.ui;
  const ID = 'specialty-mass', TITLE = 'Specialty and mass-market coffee';
  const CREDIT = 'Inspired by James Hoffmann\'s curious, evidence-first approach to coffee.';

  const HOFFMANN = [
    ['https://www.youtube.com/@jameshoffmann', 'James Hoffmann on YouTube', 'Brewing tests, tastings and explainers, supermarket coffee included.'],
    ['https://www.hachette.co.uk/titles/james-hoffmann/the-world-atlas-of-coffee-3rd-edition/9781784729868/', 'The World Atlas of Coffee, 3rd edition', 'His book on where coffee grows, how it is processed and how to brew it.']
  ];
  const MORE = [
    ['https://sca.coffee/sca-news/just-released-new-sca-white-paper-towards-a-definition-of-specialty-coffee', 'SCA: Towards a Definition of Specialty Coffee (2021)', 'The Specialty Coffee Association\'s own white paper.'],
    ['https://dailycoffeenews.com/2021/09/27/what-is-specialty-coffee-sca-offers-a-fresh-definition', 'Daily Coffee News on the new definition', 'A short, readable summary of what changed.'],
    ['https://sca.coffee/sca-news/25-magazine/issue-6/english/celebrating-erna-knutsens-specialty-coffee', 'SCA 25 Magazine: Erna Knutsen', 'The person who gave specialty coffee its name.'],
    ['https://library.ucdavis.edu/exhibit/brewed-awakening/first-wave/', 'UC Davis Library: Brewed Awakening, the first wave', 'How packaged coffee reached the home kitchen.'],
    ['https://en.wikipedia.org/wiki/Third-wave_coffee', 'Wikipedia: Third-wave coffee', 'The waves shorthand and where the term came from.'],
    ['https://en.wikipedia.org/wiki/Hills_Bros._Coffee', 'Wikipedia: Hills Bros. Coffee', 'The San Francisco roaster behind the vacuum can.'],
    ['https://perfectdailygrind.com/2021/04/a-drive-for-better-quality-how-is-supermarket-coffee-changing/', 'Perfect Daily Grind: how is supermarket coffee changing? (2021)', 'What has shifted on the grocery shelf.'],
    ['https://perfectdailygrind.com/2024/08/specialty-coffee-improves-quality-in-wider-industry/', 'Perfect Daily Grind: raising standards more widely (2024)', 'How specialty habits spread through the rest of the trade.'],
    ['https://www.coffeereview.com/single-origin-coffees-in-supermarkets/', 'Coffee Review: single-origin coffees in supermarkets', 'Blind cuppings of bags you can pick up with the groceries.'],
    ['https://royalcoffee.com/roasters-practical-guide-to-coffee-blending/', 'Royal Coffee: a roaster\'s practical guide to blending', 'How blends are built and kept steady.']
  ];
  const links = list => html`<ul class="links" data-nospeak>${list.map(([url, name, note]) => html`<li><a href="${url}" target="_blank" rel="noopener">${name}</a><span>${note}</span></li>`)}</ul>`;

  const body = () => html`<p>Two ways of making and selling coffee, each with its own craft and its own pleasures. Neither says anything about the person holding the mug.</p>
    <h2>What each one is</h2>
    <p><strong>Specialty</strong> was defined by the Specialty Coffee Association (SCA) in 2021 by its distinctive attributes, in the cup and in its story (origin, producer, process), that earn it extra value. The older shorthand is a score of 80 points or more at cupping, a formal tasting.</p>
    <p><strong>Mass market</strong> is coffee made at scale for consistency and value. It is usually blended from several origins that change through the year and roasted to a steady house flavour. Origin and roast date are usually not on the bag.</p>
    <h2>How mass-market coffee is made</h2>
    <p>Roasters buy green (unroasted) coffee on the global market and blend several origins, so the bag tastes the same all year even as harvests and prices move.</p>
    <p>The roast is often darker, which smooths the differences between origins and builds roast sweetness. A label that says medium can be quite dark.</p>
    <p>The coffee is then ground or left whole and packed for a long shelf life. Long distribution chains mean it can spend weeks in transit.</p>
    <h2>A short history</h2>
    <ul><li><strong>1900:</strong> Hills Bros. first vacuum-packed roasted coffee, which began the supermarket era of the vacuum can.</li>
      <li><strong>1974:</strong> Erna Knutsen used the phrase "specialty coffee" in the Tea &amp; Coffee Trade Journal, for coffees with distinctive flavour from special microclimates.</li>
      <li><strong>1982:</strong> the Specialty Coffee Association of America formed.</li></ul>
    <p>People often describe the story as waves. The first is the vacuum can. The second is café culture, from Peet's in the 1960s through Starbucks. The third treats coffee like fresh produce, with origin and producer first; the term is usually credited to Trish Rothgeb in 2003, though Timothy Castle had used it around 1999 to 2000. The waves overlap, and all three are still with us.</p>
    <h2>The flavours each chases</h2>
    <p>Specialty chases origin character: clarity, acidity and variety from one bag to the next.</p>
    <p>Mass market chases body and roast sweetness (chocolate, caramel, toasted nut), few surprises, and the same comforting cup every time, one that works with milk and sugar too.</p>
    <p>Both are design goals. A cup that does what you hoped is a good cup.</p>
    <h2>How mass market has improved</h2>
    <p>Grocery shelves now carry more single origins and better blends, store brands are pushing quality, and specialty roasters sell in supermarkets. Coffee Review's supermarket cuppings found that price does not track quality. Freshness is still the main gap.</p>
    <h2>Brewing a great cup of mass-market coffee</h2>
    <ul><li>Buy whole bean if you can, and grind just before you brew.</li>
      <li>Look for a roast or best-before date and take the freshest.</li>
      <li>Store it sealed and cool.</li>
      <li>Brew a little stronger and a little cooler, with a short, gentle bloom.</li>
      <li>Taste, then change one thing at a time.</li>
      <li>Milk and sugar are welcome.</li></ul>
    <h2 id="further" data-nospeak>Further reading</h2>
    <p data-nospeak>These open in a new tab and need a connection.</p>
    <h3 data-nospeak>The person who inspired Bloom</h3>
    <p data-nospeak>James Hoffmann is the 2007 World Barista Champion and co-founder of Square Mile Coffee Roasters. His curious, evidence-minded and never snobbish approach inspired this app.</p>
    ${links(HOFFMANN)}
    <h3 data-nospeak>Definitions, history and craft</h3>
    ${links(MORE)}`;

  B.reads = {
    CREDIT,
    list: [{ id: ID, title: TITLE, kicker: 'Two ways of making coffee, both worth enjoying', minutes: 4, body }],
    /* the one line shown wherever a style is explained */
    link: () => html`<a class="tbtn styleq" href="#/learn/a/${ID}">What’s the difference?</a>`,
    /* over the bag form, so nothing typed there is lost */
    openSheet: () => B.ui.sheet({ title: TITLE, full: true, body: html`<article class="read">${body()}</article>`, footer: html`<button class="btn primary" data-close>Done</button>` })
  };
})();
