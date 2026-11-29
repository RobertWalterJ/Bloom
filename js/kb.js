/* Bloom knowledge base */
(function () {
  function F(family, sub, color, notes) { return { family: family, sub: sub, color: color, notes: notes }; }

  var flavours = [
    F('Fruity', 'Berry', '#A8365F', ['Blueberry', 'Blackcurrant', 'Raspberry', 'Strawberry', 'Blackberry', 'Cranberry']),
    F('Fruity', 'Dried fruit', '#8A4A3C', ['Raisin', 'Prune', 'Fig', 'Date', 'Tamarind']),
    F('Fruity', 'Citrus', '#C4A012', ['Lemon', 'Lime', 'Grapefruit', 'Orange', 'Bergamot', 'Tangerine']),
    F('Fruity', 'Stone fruit', '#D9693C', ['Peach', 'Apricot', 'Nectarine', 'Plum', 'Cherry']),
    F('Fruity', 'Tropical', '#D68B1F', ['Mango', 'Passion fruit', 'Pineapple', 'Lychee', 'Papaya', 'Guava', 'Banana', 'Coconut']),
    F('Fruity', 'Other fruit', '#C44F4F', ['Green apple', 'Red apple', 'Pear', 'Red grape', 'Watermelon', 'Pomegranate', 'Melon', 'Rhubarb']),
    F('Floral', 'Floral', '#B0589C', ['Jasmine', 'Rose', 'Hibiscus', 'Lavender', 'Orange blossom', 'Elderflower', 'Honeysuckle']),
    F('Floral', 'Tea', '#8F6BA8', ['Black tea', 'Earl Grey', 'Chamomile', 'Green tea']),
    F('Sweet', 'Sugar-browning', '#B9772E', ['Caramel', 'Brown sugar', 'Panela', 'Toffee', 'Molasses', 'Butterscotch']),
    F('Sweet', 'Honey & syrup', '#CC9A2E', ['Honey', 'Maple syrup', 'Golden syrup']),
    F('Sweet', 'Vanilla', '#C9A66B', ['Vanilla', 'Marshmallow']),
    F('Nutty & cocoa', 'Nutty', '#9A6B3F', ['Almond', 'Hazelnut', 'Peanut', 'Walnut', 'Cashew']),
    F('Nutty & cocoa', 'Cocoa', '#7A4A3A', ['Milk chocolate', 'Dark chocolate', 'Cocoa nib', 'Cocoa powder']),
    F('Spice', 'Spice', '#B5502B', ['Cinnamon', 'Clove', 'Cardamom', 'Nutmeg', 'Black pepper', 'Anise', 'Ginger']),
    F('Sour & fermented', 'Acidity', '#8FAE2E', ['Malic', 'Citric', 'Tartaric', 'Phosphoric']),
    F('Sour & fermented', 'Winey & boozy', '#8E3B5A', ['Winey', 'Rum', 'Whisky', 'Brandy', 'Fermented']),
    F('Green & vegetal', 'Vegetal', '#5E9E4B', ['Tomato', 'Bell pepper', 'Green pea', 'Fresh-cut grass']),
    F('Green & vegetal', 'Herbal & woody', '#4F8A6A', ['Herbal', 'Cedar', 'Hay']),
    F('Roasted', 'Cereal', '#A07D4A', ['Toast', 'Malt', 'Biscuit']),
    F('Roasted', 'Tobacco & smoke', '#6F625A', ['Pipe tobacco', 'Smoky', 'Ashy', 'Burnt']),
    F('Other', 'Savoury', '#7C8F9C', ['Earthy', 'Salty', 'Umami']),
    F('Other', 'Papery/stale', '#8F8F7A', ['Papery', 'Cardboard', 'Rubber', 'Musty', 'Stale'])
  ];

  var grindDescriptors = [
    { id: 'extra-fine', label: 'Extra fine', index: 1, like: 'flour, espresso' },
    { id: 'fine', label: 'Fine', index: 2.5, like: 'fine sand, Moka pot' },
    { id: 'medium-fine', label: 'Medium-fine', index: 4, like: 'table salt, AeroPress' },
    { id: 'medium', label: 'Medium', index: 5.5, like: 'coarse sand, flat-bed drip' },
    { id: 'medium-coarse', label: 'Medium-coarse', index: 7, like: 'rough sea salt, Chemex' },
    { id: 'coarse', label: 'Coarse', index: 8.5, like: 'kosher salt, French press' },
    { id: 'extra-coarse', label: 'Extra coarse', index: 10, like: 'cracked peppercorns, cold brew' }
  ];

  var shopGrinds = { 'pourover': 5, 'aeropress': 4, 'frenchpress': 8.5, 'drip': 5.5, 'espresso': 1.5, 'chemex': 6 };

  var noteAliases = {
    'cassis': 'Blackcurrant', 'black currant': 'Blackcurrant', 'black currants': 'Blackcurrant', 'blackcurrants': 'Blackcurrant',
    'blueberries': 'Blueberry', 'blue berry': 'Blueberry', 'blueberry jam': 'Blueberry',
    'raspberries': 'Raspberry', 'red berries': 'Raspberry', 'berries': 'Raspberry', 'mixed berries': 'Raspberry',
    'strawberries': 'Strawberry', 'jammy': 'Strawberry', 'berry jam': 'Strawberry',
    'blackberries': 'Blackberry', 'cranberries': 'Cranberry',
    'raisins': 'Raisin', 'sultana': 'Raisin', 'dried fruit': 'Raisin', 'prunes': 'Prune', 'figs': 'Fig', 'dates': 'Date',
    'lemons': 'Lemon', 'lemon zest': 'Lemon', 'lemonade': 'Lemon', 'lime zest': 'Lime', 'pink grapefruit': 'Grapefruit',
    'citrus': 'Orange', 'orange peel': 'Orange', 'orange zest': 'Orange', 'oranges': 'Orange',
    'clementine': 'Tangerine', 'mandarin': 'Tangerine', 'tangerines': 'Tangerine',
    'stonefruit': 'Peach', 'stone fruit': 'Peach', 'peaches': 'Peach', 'apricots': 'Apricot', 'nectarines': 'Nectarine',
    'plums': 'Plum', 'red plum': 'Plum', 'cherries': 'Cherry', 'black cherry': 'Cherry', 'maraschino': 'Cherry',
    'mangoes': 'Mango', 'mangos': 'Mango', 'passionfruit': 'Passion fruit', 'passion-fruit': 'Passion fruit',
    'pineapples': 'Pineapple', 'lychees': 'Lychee', 'litchi': 'Lychee', 'guavas': 'Guava', 'bananas': 'Banana',
    'pawpaw': 'Papaya', 'tropical fruit': 'Mango',
    'apple': 'Red apple', 'apples': 'Red apple', 'green apples': 'Green apple', 'pears': 'Pear',
    'grape': 'Red grape', 'grapes': 'Red grape',
    'florals': 'Jasmine', 'floral': 'Jasmine', 'jasmin': 'Jasmine', 'flowers': 'Jasmine',
    'rose petal': 'Rose', 'roses': 'Rose', 'rosewater': 'Rose', 'hibiscus tea': 'Hibiscus', 'orange blossoms': 'Orange blossom', 'neroli': 'Orange blossom',
    'tea-like': 'Black tea', 'tea': 'Black tea', 'earl grey tea': 'Earl Grey', 'chamomile tea': 'Chamomile', 'camomile': 'Chamomile',
    'caramelized sugar': 'Caramel', 'burnt sugar': 'Caramel', 'dulce de leche': 'Caramel',
    'brown sugars': 'Brown sugar', 'muscovado': 'Brown sugar', 'demerara': 'Brown sugar', 'raw sugar': 'Brown sugar',
    'sugar cane': 'Panela', 'sugarcane': 'Panela', 'treacle': 'Molasses',
    'honeyed': 'Honey', 'floral honey': 'Honey', 'maple': 'Maple syrup',
    'vanilla bean': 'Vanilla', 'vanilla pod': 'Vanilla',
    'chocolate': 'Milk chocolate', 'chocolatey': 'Milk chocolate', 'milk choc': 'Milk chocolate',
    'dark choc': 'Dark chocolate', 'bittersweet chocolate': 'Dark chocolate', 'baker\'s chocolate': 'Dark chocolate',
    'cacao': 'Cocoa nib', 'cacao nibs': 'Cocoa nib', 'cocoa nibs': 'Cocoa nib', 'cocoa': 'Cocoa powder',
    'almonds': 'Almond', 'hazelnuts': 'Hazelnut', 'peanuts': 'Peanut', 'walnuts': 'Walnut', 'nutty': 'Hazelnut',
    'spices': 'Cinnamon', 'baking spices': 'Cinnamon', 'cloves': 'Clove', 'cardamon': 'Cardamom', 'pepper': 'Black pepper', 'black peppercorn': 'Black pepper',
    'wine': 'Winey', 'wine-like': 'Winey', 'boozy': 'Winey', 'red wine': 'Winey', 'rum-like': 'Rum', 'bourbon': 'Whisky', 'whiskey': 'Whisky',
    'malic acid': 'Malic', 'citric acid': 'Citric', 'tartaric acid': 'Tartaric',
    'tomatoes': 'Tomato', 'capsicum': 'Bell pepper', 'green pepper': 'Bell pepper', 'cedarwood': 'Cedar',
    'tobacco': 'Pipe tobacco', 'smoke': 'Smoky', 'toasted': 'Toast', 'toasty': 'Toast', 'toasted bread': 'Toast',
    'cereal': 'Malt', 'malty': 'Malt', 'graham': 'Biscuit', 'cookie': 'Biscuit', 'dirt': 'Earthy', 'cardboardy': 'Cardboard'
  };

  var origins = {
    'Ethiopia': {
      continent: 'Africa', subregions: ['Yirgacheffe', 'Guji', 'Sidama', 'Gedeb', 'Limu', 'Harrar'],
      altitude: '1,800–2,300 m', harvest: 'Oct–Jan', processes: ['Washed', 'Natural'],
      varieties: ['Ethiopian landraces', '74110 / 74158', 'Wush Wush'],
      profile: ['Jasmine', 'Bergamot', 'Lemon', 'Blueberry', 'Peach'],
      primer: 'Ethiopia is the birthplace of Coffea arabica, and the genetic diversity of its forests is unmatched anywhere else. Most coffee comes from millions of smallholders who deliver cherry to washing stations or dry it as natural lots, then it is sold under regional names like Yirgacheffe, Guji and Sidama. Heirloom landrace varieties, high altitude and long, slow ripening are why Ethiopian coffees are so aromatic and delicate. Washed lots tend toward tea and citrus, while naturals lean into berries and tropical fruit.',
      lookFor: 'A clear, floral aroma and a bright, tea-like cup with a clean finish. Ask the roaster whether it is a washed or natural lot, and which washing station or cooperative it came from.',
      brewTip: 'Washed Ethiopians sing at 94–96 °C with a slightly finer grind; keep naturals a touch cooler if they taste jammy or boozy.',
      neighbours: ['Kenya', 'Burundi', 'Yemen']
    },
    'Kenya': {
      continent: 'Africa', subregions: ['Nyeri', 'Kirinyaga', 'Kiambu', "Murang'a", 'Embu'],
      altitude: '1,500–2,100 m', harvest: 'Oct–Dec main crop, Jun–Aug fly crop', processes: ['Washed', 'Double fermentation (Kenyan style)'],
      varieties: ['SL28', 'SL34', 'Ruiru 11', 'Batian'],
      profile: ['Blackcurrant', 'Grapefruit', 'Tomato', 'Brown sugar', 'Black tea'],
      primer: 'Kenyan coffee is famous for a juicy, wine-like acidity and a savoury-sweet blackcurrant character. Many smallholders belong to cooperatives that deliver cherry to a central factory (a washing station), and lots are often sold at a national auction in Nairobi. Red volcanic soils, high altitude and the SL28 and SL34 varieties are all credited with the cup. Grading is by bean size, with AA and AB the best known.',
      lookFor: 'Bright, structured acidity that feels juicy rather than sharp, with a long sweet finish. Ask which factory and cooperative it came from, and the variety if known.',
      brewTip: 'Kenyans reward a slightly hotter, finer brew to unlock sweetness; if it tastes sharp, go a touch coarser.',
      neighbours: ['Ethiopia', 'Rwanda', 'Burundi']
    },
    'Rwanda': {
      continent: 'Africa', subregions: ['Nyamasheke', 'Rutsiro', 'Huye', 'Gakenke'],
      altitude: '1,500–2,100 m', harvest: 'Mar–Jun', processes: ['Washed', 'Natural', 'Honey'],
      varieties: ['Bourbon', 'Yellow Bourbon'],
      profile: ['Red apple', 'Orange', 'Black tea', 'Brown sugar', 'Cranberry'],
      primer: 'Rwanda is a small, hilly country where coffee is grown by hundreds of thousands of smallholders, usually on tiny plots. Washing stations, often cooperatively or privately run, are central to quality, and the focus on careful sorting and fermentation has raised the reputation of the country over recent decades. Bourbon is the dominant variety. The cups are typically sweet, tidy and balanced.',
      lookFor: 'A clean, sweet cup with gentle fruit and a tea-like finish. Ask for the washing station name and whether the lot was sorted by hand.',
      brewTip: 'Rwandan coffees are forgiving; start at 94 °C and a medium grind and adjust by taste.',
      neighbours: ['Burundi', 'Kenya', 'Uganda']
    },
    'Burundi': {
      continent: 'Africa', subregions: ['Kayanza', 'Ngozi', 'Muyinga', 'Kirundo'],
      altitude: '1,700–2,000 m', harvest: 'Mar–Jul', processes: ['Washed', 'Natural'],
      varieties: ['Bourbon', 'Yellow Bourbon'],
      profile: ['Red apple', 'Cherry', 'Orange', 'Floral', 'Black tea'].map(function (n) { return n === 'Floral' ? 'Jasmine' : n; }),
      primer: 'Burundi shares its hills, altitude and Bourbon heritage with its neighbour Rwanda, and it is sometimes described as quietly underrated. Coffee comes from smallholders who deliver to washing stations, and the quality of the best lots has risen markedly as sorting and processing improve. The cup is often sweet, fruity and gentle, with tea-like clarity.',
      lookFor: 'Sweetness, balanced fruit and a smooth mouthfeel. Ask about the washing station and how the cherry was sorted.',
      brewTip: 'A medium grind at 93–95 °C usually shows these coffees at their gentlest and sweetest.',
      neighbours: ['Rwanda', 'Kenya', 'Ethiopia']
    },
    'Uganda': {
      continent: 'Africa', subregions: ['Mount Elgon', 'Bugisu', 'Rwenzori'],
      altitude: '1,300–2,200 m', harvest: 'Oct–Feb', processes: ['Washed', 'Natural'],
      varieties: ['SL14', 'SL28', 'Bourbon', 'Typica'],
      profile: ['Dark chocolate', 'Red grape', 'Orange', 'Brown sugar', 'Cedar'],
      primer: 'Uganda produces both robusta and arabica, and the arabica grows mostly on the slopes of Mount Elgon and in the Rwenzori mountains. Smallholder farms dominate, and the best arabica lots are carefully washed or naturally processed. The cup can be heavy and chocolatey, though careful lots from high altitude can show real brightness and fruit.',
      lookFor: 'Cleanliness is the first thing to check: look for a bright, fruit-led cup without the heaviness of lower grades. Ask whether it is arabica from Mount Elgon or another named area.',
      brewTip: 'A medium grind and 94 °C usually give a rounded, sweet cup.',
      neighbours: ['Rwanda', 'Kenya', 'Tanzania']
    },
    'Tanzania': {
      continent: 'Africa', subregions: ['Kilimanjaro', 'Mbeya', 'Mbozi', 'Ruvuma'],
      altitude: '1,200–2,000 m', harvest: 'Jul–Dec', processes: ['Washed'],
      varieties: ['Bourbon', 'Typica', 'Kent'],
      profile: ['Blackcurrant', 'Orange', 'Brown sugar', 'Black tea', 'Dark chocolate'],
      primer: 'Tanzania grows coffee on the slopes of Mount Kilimanjaro and in the southern highlands near Mbeya and Ruvuma. Many farms are small, and estates and cooperatives both play a role. The country is also known for its peaberry lots, a natural mutation in which a single round bean forms in the cherry instead of two flat ones. The cup often shows a Kenya-like brightness with a rounder body.',
      lookFor: 'Lively acidity balanced by sweetness. If you buy a peaberry, taste it beside a regular lot to see if you notice a difference.',
      brewTip: 'A medium grind with water around 94 °C is a sensible starting point.',
      neighbours: ['Kenya', 'Uganda', 'Rwanda']
    },
    'DR Congo': {
      continent: 'Africa', subregions: ['South Kivu', 'North Kivu', 'Lake Kivu shore'],
      altitude: '1,400–2,000 m', harvest: 'Apr–Aug', processes: ['Washed', 'Natural'],
      varieties: ['Bourbon', 'Typica'],
      profile: ['Red apple', 'Orange', 'Black tea', 'Brown sugar', 'Cherry'],
      primer: 'The Kivu region of eastern DR Congo sits in the same fertile volcanic highlands as Rwanda and Burundi. Smallholders and cooperatives grow Bourbon and other older varieties, and specialty lots have been appearing from washing stations around Lake Kivu. Infrastructure and security remain difficult, so careful roasters often work directly with cooperatives. The cup is typically sweet, fruity and tea-like.',
      lookFor: 'Clean sweetness and bright fruit. Ask about the cooperative and the washing station, and how the coffee was exported.',
      brewTip: 'Treat it much like a Rwandan: medium grind, around 94 °C, and let sweetness lead.',
      neighbours: ['Rwanda', 'Burundi', 'Uganda']
    },
    'Yemen': {
      continent: 'Asia', subregions: ['Haraz', 'Bani Matar', 'Hajjah'],
      altitude: '1,500–2,500 m', harvest: 'Oct–Feb', processes: ['Natural'],
      varieties: ['Yemeni landraces', 'Typica'],
      profile: ['Raisin', 'Dark chocolate', 'Winey', 'Cardamom', 'Cedar'],
      primer: 'Yemen has one of the oldest coffee-growing traditions in the world, with plantings on steep, dry-farmed terraces high in the mountains. Cherry is traditionally dried whole on rooftops, producing natural coffee with complex, wine-like and spiced character. Production is very small and logistics are difficult, so lots are scarce and often expensive. Varieties are local landraces that have adapted over centuries.',
      lookFor: 'Transparent sourcing matters most here. Ask about the region, the exporter and how the lot was sorted for defects.',
      brewTip: 'Go gentle: a medium grind and slightly cooler water often keep the cup sweet rather than muddy.',
      neighbours: ['Ethiopia', 'India', 'Kenya']
    },
    'Colombia': {
      continent: 'South America', subregions: ['Huila', 'Nariño', 'Cauca', 'Tolima', 'Antioquia'],
      altitude: '1,500–2,100 m', harvest: 'Oct–Dec main, Apr–Jun mitaca (varies by region)', processes: ['Washed', 'Natural', 'Honey', 'Anaerobic'],
      varieties: ['Caturra', 'Castillo', 'Typica', 'Bourbon', 'Pink Bourbon', 'Gesha'],
      profile: ['Red apple', 'Orange', 'Caramel', 'Cherry', 'Milk chocolate'],
      primer: 'Colombia is one of the largest arabica producers, and its coffee grows on small family farms across the Andes. Because the country sits near the equator, different regions harvest at different times, so fresh crop is available through much of the year. Farmers often wet-mill at home and sell parchment to co-operatives or exporters. The result is a country with an enormous range of cups, from classic caramel and red fruit to experimental fermentation lots.',
      lookFor: 'Cleanliness and sweetness. For single-farm lots, ask the roaster for the farm, variety and process; for blends, look for a named region.',
      brewTip: 'Medium grind, 94–95 °C. If a Colombian tastes dull, try a finer grind before adjusting anything else.',
      neighbours: ['Ecuador', 'Peru', 'Costa Rica']
    },
    'Ecuador': {
      continent: 'South America', subregions: ['Loja', 'Pichincha', 'Imbabura', 'Zamora-Chinchipe'],
      altitude: '1,400–2,000 m', harvest: 'Apr–Sep', processes: ['Washed', 'Natural', 'Honey', 'Anaerobic'],
      varieties: ['Sidra', 'Typica', 'Bourbon', 'Caturra', 'Gesha'],
      profile: ['Peach', 'Orange', 'Rose', 'Honey', 'Passion fruit'],
      primer: 'Ecuador is a small producer that has been getting attention from specialty roasters, particularly for the variety Sidra and for careful experimental processing. Many farms are small, and a number of producers invest heavily in their own drying and fermentation. Altitude and equatorial sun give plenty of ripening time. Cups are often floral and fruity.',
      lookFor: 'Sweetness paired with delicate floral and fruit notes. Ask about the variety and processing method, since both vary widely here.',
      brewTip: 'Delicate lots do well around 93–95 °C with a medium-fine grind and gentle pouring.',
      neighbours: ['Colombia', 'Peru', 'Panama']
    },
    'Peru': {
      continent: 'South America', subregions: ['Cajamarca', 'Amazonas', 'Cusco', 'Junín', 'Puno'],
      altitude: '1,200–2,000 m', harvest: 'Apr–Sep', processes: ['Washed', 'Natural', 'Honey'],
      varieties: ['Typica', 'Caturra', 'Bourbon', 'Catimor'],
      profile: ['Milk chocolate', 'Red apple', 'Orange', 'Brown sugar', 'Almond'],
      primer: 'Peruvian coffee is grown by tens of thousands of smallholders, mostly in cooperatives, across northern and southern Andean valleys. Organic production is common. The cup is often soft, sweet and balanced, with a mild acidity that makes it an easy daily brew. Specialty lots from higher valleys can show considerably more fruit and structure.',
      lookFor: 'Look for named cooperatives or single farms, and a clean cup that shows sweetness rather than baggy or woody notes.',
      brewTip: 'A medium grind at 94 °C and a moderate ratio of 1:16 suits most Peruvians.',
      neighbours: ['Colombia', 'Bolivia', 'Ecuador']
    },
    'Bolivia': {
      continent: 'South America', subregions: ['Caranavi', 'Yungas', 'Samaipata'],
      altitude: '1,400–2,000 m', harvest: 'Apr–Sep', processes: ['Washed', 'Natural', 'Honey'],
      varieties: ['Typica', 'Caturra', 'Catuaí', 'Gesha'],
      profile: ['Peach', 'Orange', 'Honey', 'Red apple', 'Jasmine'],
      primer: 'Bolivian coffee grows in the steep, humid Yungas valleys, often on small, family-run plots. Production volumes are small, and quality has been climbing with better processing and specialty-focused producers. Some farms have become well known for Gesha and other careful lots. Cups are often soft, sweet and delicate.',
      lookFor: 'A tidy, sweet cup with gentle florals. Ask about the farm or cooperative and the altitude.',
      brewTip: 'Delicate lots usually benefit from a slightly finer grind and 94–96 °C.',
      neighbours: ['Peru', 'Colombia', 'Ecuador']
    },
    'Brazil': {
      continent: 'South America', subregions: ['Minas Gerais', 'Cerrado Mineiro', 'Sul de Minas', 'Espírito Santo', 'São Paulo', 'Bahia'],
      altitude: '800–1,300 m', harvest: 'May–Sep', processes: ['Natural', 'Pulped natural', 'Washed'],
      varieties: ['Mundo Novo', 'Catuaí', 'Bourbon', 'Yellow Bourbon'],
      profile: ['Milk chocolate', 'Hazelnut', 'Caramel', 'Brown sugar', 'Peanut'],
      primer: 'Brazil is by far the largest coffee producer, with farms ranging from tiny family plots to huge, highly mechanized estates. The land is relatively flat and altitude lower than in many origins, so coffees are often mechanically harvested and dried as naturals or pulped naturals. The classic Brazilian cup is low in acidity, heavy in body, and sweet with nuts and chocolate. Specialty producers are also exploring higher-altitude fruit and fermentation lots.',
      lookFor: 'Sweetness and a creamy body. Ask whether it is natural or pulped natural, and what variety.',
      brewTip: 'Brazilian coffees often like slightly cooler water and a medium grind; if flat, go a little finer.',
      neighbours: ['Colombia', 'Honduras', 'Nicaragua']
    },
    'Costa Rica': {
      continent: 'Central America', subregions: ['Tarrazú', 'West Valley', 'Central Valley', 'Tres Ríos', 'Brunca'],
      altitude: '1,200–2,000 m', harvest: 'Nov–Mar', processes: ['Washed', 'Honey', 'Natural'],
      varieties: ['Caturra', 'Catuaí', 'Villa Sarchí', 'Gesha'],
      profile: ['Honey', 'Orange', 'Brown sugar', 'Red apple', 'Cherry'],
      primer: 'Costa Rica is known for tidy, careful processing and for the micromill revolution, where individual farm families began washing and drying their own coffee. Honey processing grew here, in the form of white, yellow, red and black honey lots that vary in how much fruit mucilage is left on the bean. Cups are typically sweet, bright and clean.',
      lookFor: 'Balanced sweetness with crisp acidity. Ask about the micromill and the honey level if relevant.',
      brewTip: 'A medium grind at 94 °C works well; honey lots can taste even sweeter with a slightly coarser grind.',
      neighbours: ['Panama', 'Guatemala', 'Colombia']
    },
    'Panama': {
      continent: 'Central America', subregions: ['Boquete', 'Volcán', 'Renacimiento'],
      altitude: '1,200–2,000 m', harvest: 'Nov–Mar', processes: ['Washed', 'Natural', 'Honey', 'Anaerobic'],
      varieties: ['Gesha', 'Caturra', 'Typica', 'Catuaí'],
      profile: ['Jasmine', 'Bergamot', 'Peach', 'Honey', 'Orange'],
      primer: 'Panama is known above all for Gesha, which came to wide attention after a Boquete estate entered it in a national competition in the early 2000s. Farms are mostly medium to large estates, with notable producers in Boquete, Volcán and Renacimiento. The cups are often floral, tea-like and elegant, and prices can be very high at auction.',
      lookFor: 'Delicate florals, citrus and clarity. Ask about farm, variety, process and elevation.',
      brewTip: 'Be gentle: a medium-fine grind, 92–94 °C and a careful pour often protect the fragile aromatics.',
      neighbours: ['Costa Rica', 'Ecuador', 'Colombia']
    },
    'Guatemala': {
      continent: 'Central America', subregions: ['Antigua', 'Huehuetenango', 'Atitlán', 'Cobán', 'Acatenango', 'San Marcos'],
      altitude: '1,300–2,000 m', harvest: 'Dec–Mar', processes: ['Washed', 'Natural', 'Honey'],
      varieties: ['Bourbon', 'Caturra', 'Catuaí', 'Pacamara', 'Typica'],
      profile: ['Dark chocolate', 'Brown sugar', 'Orange', 'Red apple', 'Cinnamon'],
      primer: 'Guatemala has eight official coffee regions with notably different climates, from volcanic Antigua to the high, dry mountains of Huehuetenango. Both large estates and many small farmers produce coffee, often sold through cooperatives and exporters. The country is known for chocolate, caramel and fruit-led cups, with higher-altitude lots offering more brightness.',
      lookFor: 'Sweetness with clean, bright acidity. Ask about the region, farm and whether the lot is from a single producer.',
      brewTip: 'A medium grind and 94–95 °C works well; if it tastes heavy, try a coarser grind.',
      neighbours: ['Honduras', 'El Salvador', 'Mexico']
    },
    'Honduras': {
      continent: 'Central America', subregions: ['Marcala', 'Copán', 'Montecillos', 'Opalaca', 'El Paraíso'],
      altitude: '1,200–1,800 m', harvest: 'Nov–Mar', processes: ['Washed', 'Natural', 'Honey'],
      varieties: ['Catuaí', 'Bourbon', 'Caturra', 'Pacas', 'Lempira'],
      profile: ['Brown sugar', 'Milk chocolate', 'Orange', 'Red apple', 'Honey'],
      primer: 'Honduras has grown quickly into one of the larger coffee producers in Central America, with mostly small family farms. Marcala was the first coffee designation of origin in the region. Quality has risen in recent years as cooperatives and specialty buyers invest in better processing. The cup is often sweet and balanced with mild fruit.',
      lookFor: 'Clean sweetness with fruit and chocolate. Ask for the region, cooperative or farm, and the process.',
      brewTip: 'A medium grind at 94 °C is an easy, forgiving starting point.',
      neighbours: ['Guatemala', 'El Salvador', 'Nicaragua']
    },
    'El Salvador': {
      continent: 'Central America', subregions: ['Apaneca-Ilamatepec', 'Chalatenango', 'Santa Ana', 'Cacahuatique'],
      altitude: '1,100–1,900 m', harvest: 'Nov–Mar', processes: ['Washed', 'Natural', 'Honey'],
      varieties: ['Bourbon', 'Pacas', 'Pacamara', 'Typica'],
      profile: ['Brown sugar', 'Milk chocolate', 'Orange', 'Red apple', 'Honey'],
      primer: 'El Salvador is a small, densely populated country with a long coffee tradition, and its volcanic soils and Bourbon heritage are widely credited for sweet, balanced cups. The Pacas and Pacamara varieties both have strong links to the country. Farms range from small family plots to larger estates, and many producers focus on traceable, fully washed or honey lots.',
      lookFor: 'Sweetness, soft acidity and a silky body. Ask about the variety, especially if it is Pacamara.',
      brewTip: 'Medium grind and around 94 °C; Pacamara can reward a slightly cooler brew to keep it sweet.',
      neighbours: ['Guatemala', 'Honduras', 'Nicaragua']
    },
    'Nicaragua': {
      continent: 'Central America', subregions: ['Nueva Segovia', 'Jinotega', 'Matagalpa', 'Dipilto'],
      altitude: '1,000–1,700 m', harvest: 'Dec–Mar', processes: ['Washed', 'Natural', 'Honey'],
      varieties: ['Caturra', 'Catuaí', 'Bourbon', 'Maragogipe', 'Pacamara'],
      profile: ['Milk chocolate', 'Brown sugar', 'Orange', 'Red apple', 'Almond'],
      primer: 'Nicaragua has a growing specialty scene, with many small farms in the northern mountains and bigger estates and cooperatives alongside. Maragogipe, the large-bean variety, has a long history in the country. The coffees are generally soft, sweet and balanced, with notes of chocolate and mild fruit.',
      lookFor: 'A tidy, sweet cup. Ask about the farm or cooperative and the variety.',
      brewTip: 'Medium grind and 94 °C; if it tastes flat, raise the temperature or go a touch finer.',
      neighbours: ['Honduras', 'Costa Rica', 'El Salvador']
    },
    'Mexico': {
      continent: 'North America', subregions: ['Chiapas', 'Oaxaca', 'Veracruz', 'Puebla'],
      altitude: '900–1,800 m', harvest: 'Dec–Mar', processes: ['Washed', 'Natural', 'Honey'],
      varieties: ['Typica', 'Bourbon', 'Caturra', 'Catuaí', 'Mundo Novo'],
      profile: ['Milk chocolate', 'Almond', 'Brown sugar', 'Red apple', 'Orange'],
      primer: 'Mexico has a large number of small coffee farmers, many from indigenous communities, who often grow coffee organically under shade. Cooperatives are common. Chiapas and Oaxaca produce most of the specialty coffee. Cups are typically light-bodied, sweet and gentle, with nutty and chocolatey character and sometimes a bright fruit.',
      lookFor: 'A clean, sweet cup with a soft acidity. Ask about the cooperative and the altitude.',
      brewTip: 'A medium grind at 94–95 °C works well; use a slightly higher dose if the cup tastes thin.',
      neighbours: ['Guatemala', 'Honduras', 'El Salvador']
    },
    'Indonesia': {
      continent: 'Asia', subregions: ['Sumatra (Gayo, Lintong, Mandheling)', 'Java', 'Sulawesi (Toraja)', 'Bali', 'Flores'],
      altitude: '900–1,600 m', harvest: 'Varies by island, often Apr–Sep', processes: ['Wet-hulled', 'Washed', 'Natural'],
      varieties: ['Typica', 'Catimor', 'Ateng', 'Tim Tim'],
      profile: ['Earthy', 'Cedar', 'Pipe tobacco', 'Dark chocolate', 'Brown sugar'],
      primer: 'Indonesia is a chain of islands with coffee grown mostly by smallholders on small plots. Sumatra is especially associated with wet-hulling, known locally as giling basah, in which coffee is hulled while still wet and then dried. This creates the deep, earthy, herbal and low-acid cup that many people recognise as Sumatran. Washed and natural lots from Sulawesi, Java and Flores show a wider range of flavour.',
      lookFor: 'A syrupy body and complex, deep flavours without mustiness. Ask about the process, because quality varies widely between lots.',
      brewTip: 'A medium to medium-coarse grind and slightly cooler water often keep the cup sweet and prevent heavy bitterness.',
      neighbours: ['Papua New Guinea', 'India', 'Thailand']
    },
    'Papua New Guinea': {
      continent: 'Oceania', subregions: ['Eastern Highlands', 'Western Highlands (Wahgi Valley)', 'Simbu'],
      altitude: '1,300–1,800 m', harvest: 'May–Sep', processes: ['Washed', 'Natural'],
      varieties: ['Typica', 'Arusha', 'Bourbon', 'Catimor'],
      profile: ['Tomato', 'Orange', 'Brown sugar', 'Black tea', 'Dark chocolate'],
      primer: 'Most coffee in Papua New Guinea comes from smallholders working small garden plots in the highlands, supported by a mix of mills, plantations and exporters. Typica and Arusha varieties are widely planted. Access and infrastructure are challenging, so wet-milling quality is a big part of what makes a good lot. Cups are often soft, sweet and fruity with a gentle acidity.',
      lookFor: 'A clean, sweet cup and a transparent supply chain. Ask the roaster which cooperative or mill it came from.',
      brewTip: 'Medium grind at 94 °C is a good start.',
      neighbours: ['Indonesia', 'Kenya', 'Colombia']
    },
    'India': {
      continent: 'Asia', subregions: ['Chikmagalur', 'Kodagu (Coorg)', 'Nilgiris', 'Baba Budangiri'],
      altitude: '800–1,600 m', harvest: 'Nov–Feb', processes: ['Washed', 'Natural', 'Monsooned'],
      varieties: ['Kent', 'S795', 'Catimor', 'Sln.9'],
      profile: ['Dark chocolate', 'Cardamom', 'Black pepper', 'Cedar', 'Brown sugar'],
      primer: 'Indian coffee is grown under a diverse shade canopy, often alongside spices like pepper and cardamom, in the Western Ghats and a few other hills. Estates and smallholdings both contribute. Monsooned Malabar is a unique Indian style, in which coffee is exposed to humid monsoon winds to give it a mellow, heavy, low-acid, woody cup. Standard washed and natural lots offer more sweetness and chocolate.',
      lookFor: 'A smooth, spice-tinged cup. Ask whether it is monsooned or conventionally processed.',
      brewTip: 'A medium to medium-coarse grind at 93–94 °C avoids bitterness in these heavier cups.',
      neighbours: ['Indonesia', 'Yemen', 'Brazil']
    },
    'China': {
      continent: 'Asia', subregions: ['Yunnan', 'Pu\'er', 'Baoshan', 'Dehong'],
      altitude: '1,100–1,600 m', harvest: 'Nov–Mar', processes: ['Washed', 'Natural', 'Honey'],
      varieties: ['Catimor', 'Typica', 'Bourbon', 'Gesha'],
      profile: ['Milk chocolate', 'Brown sugar', 'Orange', 'Black tea', 'Almond'],
      primer: 'Almost all of China\'s coffee comes from Yunnan province in the south-west. Arabica was introduced in the 20th century and many farms use Catimor varieties, though a growing group of producers are working with Typica, Bourbon and Gesha. Smallholders and estates sell to local buyers and some international roasters. The cup is typically sweet, mellow and moderate in acidity.',
      lookFor: 'A tidy sweetness and good clarity. Ask about the variety and the processing method.',
      brewTip: 'A medium grind and 93–95 °C is a sensible start; adjust finer if it tastes dull.',
      neighbours: ['Myanmar', 'Thailand', 'Indonesia']
    },
    'Myanmar': {
      continent: 'Asia', subregions: ['Shan State', 'Ywangan', 'Pyin Oo Lwin', 'Mogok'],
      altitude: '1,000–1,500 m', harvest: 'Nov–Mar', processes: ['Washed', 'Natural', 'Honey'],
      varieties: ['Catimor', 'Typica', 'Bourbon', 'SL34'],
      profile: ['Milk chocolate', 'Brown sugar', 'Orange', 'Red apple', 'Honey'],
      primer: 'Myanmar is a newer name on specialty menus, with smallholders in Shan State, Pyin Oo Lwin and Mogok growing mostly Catimor and a few older varieties. Many farms are small, and efforts to improve processing and sorting have helped lift the quality. Cups are often sweet, soft and fruity. Supply can be inconsistent, so it pays to ask roasters about the source.',
      lookFor: 'Cleanliness and sweetness. Ask which cooperative or mill the coffee came from.',
      brewTip: 'Start at 94 °C with a medium grind and adjust to taste.',
      neighbours: ['China', 'Thailand', 'India']
    },
    'Thailand': {
      continent: 'Asia', subregions: ['Chiang Mai', 'Chiang Rai', 'Doi Chang', 'Doi Tung'],
      altitude: '1,000–1,600 m', harvest: 'Nov–Mar', processes: ['Washed', 'Natural', 'Honey'],
      varieties: ['Catimor', 'Typica', 'Bourbon', 'Caturra'],
      profile: ['Milk chocolate', 'Brown sugar', 'Orange', 'Black tea', 'Honey'],
      primer: 'Thailand\'s specialty coffee is grown mainly in the northern mountains by smallholders, including many hill-tribe communities. Coffee was promoted there as an alternative to opium poppy cultivation and now supports a vibrant local scene. Catimor is widely planted, but Typica and other varieties are increasingly grown. The cup is often sweet and balanced, with a gentle acidity.',
      lookFor: 'A clean, balanced cup. Ask about the village or cooperative and the process.',
      brewTip: 'A medium grind at 94 °C works well; honey lots may reward a slightly finer grind.',
      neighbours: ['Myanmar', 'China', 'Indonesia']
    }
  };

  var processes = {
    'Washed': {
      aka: ['Fully washed', 'Wet process'],
      summary: 'The fruit is removed from the seed before drying, usually with a pulping machine, a fermentation tank and a wash with water. The beans are then dried with the parchment still on.',
      cupEffect: 'Washed coffees tend to be clean, bright and clear, with high definition between flavours. They are often the best way to taste an origin and a variety without much processing influence.',
      brewTip: 'A medium grind and 94–96 °C usually shows their clarity.',
      notes: ['Lemon', 'Jasmine', 'Green apple', 'Black tea', 'Peach']
    },
    'Natural': {
      aka: ['Dry process', 'Unwashed'],
      summary: 'The whole cherry is dried with the fruit intact, then hulled after drying. The seed absorbs sugars and flavours from the fruit during drying.',
      cupEffect: 'Naturals are often sweeter and fruitier, with heavier body and sometimes winey or fermented notes. Quality depends greatly on careful, even drying.',
      brewTip: 'If it tastes jammy or boozy, try a slightly coarser grind or cooler water.',
      notes: ['Blueberry', 'Strawberry', 'Mango', 'Winey', 'Raisin']
    },
    'Honey': {
      aka: ['Pulped natural', 'Miel'],
      summary: 'The skin is removed but some or all of the sticky fruit mucilage is left on the bean while it dries. The amount left on is often described as white, yellow, red or black honey.',
      cupEffect: 'The cup typically sits between washed and natural, with more sweetness and body than washed coffees and more clarity than naturals.',
      brewTip: 'A medium grind at around 94 °C usually balances sweetness and clarity.',
      notes: ['Honey', 'Brown sugar', 'Peach', 'Orange']
    },
    'Anaerobic': {
      aka: ['Anaerobic fermentation', 'Oxygen-free fermentation'],
      summary: 'Cherry or pulped coffee is sealed in tanks without oxygen and left to ferment, sometimes for days. Producers control the time, temperature and sometimes the pressure.',
      cupEffect: 'These lots often show intense fruit, spice or winey notes, and can be very sweet. When well done they are striking; if overdone they can taste boozy or sour.',
      brewTip: 'Start a little coarser and cooler to keep the flavours clear and avoid overpowering fermented notes.',
      notes: ['Winey', 'Cinnamon', 'Rum', 'Strawberry', 'Passion fruit']
    },
    'Carbonic maceration': {
      aka: ['CM', 'Carbonic'],
      summary: 'Borrowed from winemaking, the whole cherry is sealed in a tank flushed with carbon dioxide and left to ferment. The process is similar to anaerobic fermentation but with whole fruit in a CO2-rich environment.',
      cupEffect: 'The cup is often lush, juicy and fruity, with winey or spiced character. As with all intense fermentations, results vary widely from lot to lot.',
      brewTip: 'A medium grind with water around 92–94 °C often keeps the fruit lively.',
      notes: ['Winey', 'Red grape', 'Cherry', 'Clove']
    },
    'Wet-hulled': {
      aka: ['Giling basah', 'Semi-washed'],
      summary: 'Common in Indonesia, the parchment is removed while the bean is still wet, then the bean is dried to a lower moisture level. The method is fast and well suited to the humid climate.',
      cupEffect: 'It produces a deep, earthy, herbal cup with heavy body and low acidity. Quality varies, and it can range from smooth and syrupy to muddy.',
      brewTip: 'A medium-coarse grind and slightly cooler water keep the cup sweet.',
      notes: ['Earthy', 'Cedar', 'Pipe tobacco', 'Dark chocolate']
    },
    'Double fermentation (Kenyan style)': {
      aka: ['Double wash', 'Kenyan process'],
      summary: 'After the first fermentation the beans are washed, then soaked in clean water for a period before drying. The process is typical of Kenyan washing stations and is credited with helping the beans clean up and sweeten.',
      cupEffect: 'It is associated with the juicy, clear acidity and berry-like intensity that Kenyan coffees are known for.',
      brewTip: 'A medium-fine grind at 94–96 °C helps unlock the sweetness.',
      notes: ['Blackcurrant', 'Grapefruit', 'Tomato', 'Brown sugar']
    },
    'Thermal shock': {
      aka: ['Temperature shock'],
      summary: 'During fermentation the coffee is rinsed with hot and then cold water to stress the cells and affect flavour development. It is a newer, experimental technique used by a few producers.',
      cupEffect: 'The goal is a bright, aromatic cup with intense fruit and floral notes. Results depend on the producer and are not always easy to taste in isolation.',
      brewTip: 'Treat it like a delicate washed lot: medium-fine grind and 93–95 °C.',
      notes: ['Passion fruit', 'Lychee', 'Rose']
    },
    'Co-fermented': {
      aka: ['Infused', 'Inoculated', 'Fermented with additives'],
      summary: 'Coffee is fermented with added ingredients such as fruit, spices or yeast cultures, and the resulting flavours are meant to transfer to the bean. Some lots are also described as infused.',
      cupEffect: 'The cup can be strikingly aromatic, with flavours like cinnamon, strawberry or vanilla that are unusual in coffee. There is an ongoing debate about transparency and whether these flavours reflect the coffee itself, so ask the roaster what was added and judge for yourself.',
      brewTip: 'Taste carefully and keep brewing simple; coarse and cool tends to keep the aromatics from overwhelming.',
      notes: ['Cinnamon', 'Strawberry', 'Vanilla', 'Maple syrup']
    },
    'Decaf': {
      aka: ['Decaffeinated', 'Sugarcane decaf', 'Swiss Water'],
      summary: 'Caffeine is removed from green coffee, using water, ethyl acetate derived from sugarcane or other methods. Roasters label the method, and it affects the flavour.',
      cupEffect: 'Good decaf can taste sweet and rounded, with chocolate and nut notes, though some lose a bit of brightness. Fresh roasts and careful brewing make a big difference.',
      brewTip: 'Decaf beans are often more porous, so a slightly coarser grind and cooler water can avoid bitterness.',
      notes: ['Caramel', 'Milk chocolate', 'Almond']
    }
  };

  var varieties = {
    'Gesha': { lineage: 'Ethiopian landrace from the Gori Gesha forest, later propagated in Costa Rica and Panama', summary: 'Tall, delicate trees that yield little but taste exceptional at altitude. It became famous after a Panamanian estate showcased it in the early 2000s.', cup: 'Typically floral, tea-like and aromatic, with bergamot and stone fruit.' },
    'Bourbon': { lineage: 'Natural mutation of Typica from the island of Bourbon (now Réunion)', summary: 'A classic variety that spread through Latin America and East Africa. It yields moderately and is prized for sweetness.', cup: 'Often sweet and round, with caramel, red fruit and gentle acidity.' },
    'Typica': { lineage: 'One of the oldest arabica varieties, spread from Yemen worldwide', summary: 'An old, tall variety with low yield and disease susceptibility, but good cup quality.', cup: 'Typically clean, sweet and balanced.' },
    'Caturra': { lineage: 'Dwarf mutation of Bourbon found in Brazil', summary: 'A compact tree with higher yield, widely planted across Latin America.', cup: 'Often bright, citrusy and clean when grown at altitude.' },
    'Catuaí': { lineage: 'Cross of Mundo Novo and Caturra developed in Brazil', summary: 'A compact, productive variety that is widespread in Brazil and Central America.', cup: 'Typically sweet, balanced and moderately bright.' },
    'SL28': { lineage: 'Selection from Tanganyika drought-resistant varieties by Scott Laboratories in Kenya', summary: 'A cornerstone of Kenyan coffee, with excellent cup quality but vulnerability to disease.', cup: 'Famous for blackcurrant, juicy acidity and complexity.' },
    'SL34': { lineage: 'Selection from French Mission Bourbon by Scott Laboratories in Kenya', summary: 'Widely planted in Kenya, valued for quality and for tolerating rainfall.', cup: 'Typically bright and fruity, with winey acidity and sweetness.' },
    'Ruiru 11': { lineage: 'Kenyan composite hybrid bred for leaf rust and berry disease resistance', summary: 'A compact, disease-resistant variety developed in Kenya and widely planted by smallholders.', cup: 'Can be good, though many tasters find it less intense than SL28.' },
    'Batian': { lineage: 'Newer Kenyan variety bred for disease resistance and cup quality', summary: 'Released in the 2010s as an improvement over Ruiru 11 and with better cup potential.', cup: 'Often bright, fruity and clean.' },
    'Pacamara': { lineage: 'Cross of Pacas and Maragogipe developed in El Salvador', summary: 'A variety with large beans and a distinctive profile, popular in Central America.', cup: 'Often complex, with herbal, floral and tropical notes.' },
    'Maragogipe': { lineage: 'Natural mutation of Typica discovered in Brazil', summary: 'Known as the elephant bean for its large size, and low in yield.', cup: 'Typically mellow, soft and delicate.' },
    'Pink Bourbon': { lineage: 'Colombian variety whose true genetic origins are still debated', summary: 'Despite the name, it is not necessarily a Bourbon, and tests suggest it may be a hybrid. It produces cherries that ripen orange-pink.', cup: 'Often floral, sweet and juicy, with citrus and stone fruit.' },
    'Sidra': { lineage: 'Ecuadorian selection believed to be a cross of Bourbon and Typica', summary: 'A newer variety that has become a favourite among specialty farms, especially in Ecuador.', cup: 'Typically floral, fruity and aromatic.' },
    'Castillo': { lineage: 'Colombian disease-resistant variety from Cenicafé, descended from Caturra and Timor Hybrid', summary: 'A resistant, productive variety planted widely across Colombia.', cup: 'Typically sweet and balanced, with caramel and fruit.' },
    'Ethiopian landraces': { lineage: 'A diverse population of wild and locally selected arabica trees in Ethiopia', summary: 'Often called heirloom, this group includes thousands of types rather than a single variety.', cup: 'Often floral, citrusy and tea-like, with great variation.' },
    '74110 / 74158': { lineage: 'Selections from Ethiopian landraces by the Jimma Agricultural Research Centre', summary: 'Disease-resistant varieties released in the 1970s and now widespread in Ethiopia.', cup: 'Often floral, citrusy and clean.' },
    'Catimor': { lineage: 'Cross of Caturra and Timor Hybrid, bred for rust resistance', summary: 'A disease-resistant, productive group of varieties widely planted in Asia and Latin America.', cup: 'Variable. It can be flat, but good lots are sweet and balanced.' },
    'Sarchimor': { lineage: 'Cross of Villa Sarchí and Timor Hybrid, bred for rust resistance', summary: 'A group of resistant varieties often seen as higher in cup quality than some Catimor lines.', cup: 'Often sweet, with moderate acidity and balance.' },
    'Mundo Novo': { lineage: 'Natural cross of Bourbon and Sumatra types found in Brazil', summary: 'A vigorous, productive variety that became a foundation of Brazilian coffee.', cup: 'Typically sweet and nutty, with low to medium acidity.' },
    'Yellow Bourbon': { lineage: 'Natural mutation or cross of Bourbon with yellow cherries', summary: 'It produces golden-yellow cherries and is prized in Brazil, Rwanda and Burundi.', cup: 'Often very sweet and round.' },
    'Laurina': { lineage: 'Natural mutation of Bourbon, also known as Bourbon Pointu', summary: 'A rare variety with naturally lower caffeine and a slender, pointed bean.', cup: 'Typically delicate, sweet and tea-like.' },
    'Wush Wush': { lineage: 'Ethiopian landrace from the Kaffa region, named for the Wush Wush district', summary: 'A rare variety that has been planted in Colombia, Ecuador and elsewhere by specialty producers.', cup: 'Often fruity and floral, with tropical, juicy notes.' }
  };

  var roastLevels = {
    'light': { label: 'Light', summary: 'Roasted to just past first crack, so the origin, acidity and florals are front and centre, and the cup can be bright and tea-like. These beans are dense and need hotter water and a finer grind to extract well.', tempC: 96, grindShift: -0.5, ratioShift: 0 },
    'medium-light': { label: 'Medium-light', summary: 'A little more development brings sweetness forward while keeping fruit and acidity lively. A common choice for modern filter roasts.', tempC: 95, grindShift: -0.25, ratioShift: 0 },
    'medium': { label: 'Medium', summary: 'A balanced roast with caramelized sugars, softer acidity and more body. Forgiving and easy to brew.', tempC: 93, grindShift: 0, ratioShift: 0 },
    'medium-dark': { label: 'Medium-dark', summary: 'Roasted into the second crack range, with chocolate, roast and less origin character. Extracts quickly, so go coarser and cooler.', tempC: 91, grindShift: 0.5, ratioShift: 0 },
    'dark': { label: 'Dark', summary: 'Heavily roasted with smoky, bittersweet flavours and oily surfaces. Very soluble, so use cooler water and a coarser grind to avoid bitterness.', tempC: 88, grindShift: 1, ratioShift: 0 }
  };

  var methods = {
    pourover: {
      label: 'Pour over',
      brewers: ['V60', 'Kalita Wave', 'Chemex', 'Origami', 'April', 'Orea', 'Clever', 'Melitta'],
      ratio: 16.7, tempC: 95, grindIndex: 5, targetTotalS: [150, 210],
      primer: 'Pour over uses a paper or metal filter and gravity to give a clean, bright cup. The pour, the grind and the brewer shape the flow, which in turn shapes the taste. Learn one recipe and change one thing at a time.',
      tips: ['Rinse the paper with hot water to remove paper taste and preheat the brewer.', 'Bloom with about 2–3 times the coffee weight in water for 30–45 seconds.', 'Pour gently in slow spirals and keep the bed level.', 'Swirl, don\'t stir, after the final pour to flatten the bed.']
    },
    frenchpress: {
      label: 'French press',
      brewers: ['French press'],
      ratio: 16.7, tempC: 96, grindIndex: 7.5, targetTotalS: [480, 720],
      primer: 'Immersion brewing with a metal mesh leaves oils and fine particles in the cup, giving body and richness. The long-steep method here is slow, gentle and produces a clean, sweet cup.',
      tips: ['Pour all the water, steep for 4 minutes, then break the crust and skim the foam and floating grounds.', 'Wait another 5 to 8 minutes so the fines settle.', 'Plunge only to the surface to hold the grounds down; do not press hard.', 'Pour gently and leave the last few sips in the press.']
    },
    aeropress: {
      label: 'AeroPress',
      brewers: ['AeroPress', 'AeroPress Go', 'AeroPress XL'],
      ratio: 18, tempC: 96, grindIndex: 4.5, targetTotalS: [150, 240],
      primer: 'The AeroPress combines immersion and pressure. This recipe uses the standard orientation with all the water in at once and the plunger set to hold the vacuum. It is a forgiving brewer that works for light and medium roasts.',
      tips: ['Rinse the paper filter and add the water in one pour.', 'Place the plunger on top to create a vacuum, and wait 2 minutes.', 'Swirl gently, wait 30 seconds, then press gently for about 30 seconds.', 'Stop at the hiss and dilute to taste.']
    }
  };

  var issues = [
    { id: 'sour', label: 'Sour', group: 'taste', direction: 'under', causes: ['Grind too coarse', 'Water not hot enough', 'Brew too short or too fast', 'Roast is very light and needs more energy'], fixes: ['Grind one step finer', 'Raise the water temperature', 'Pour more slowly or extend the brew time', 'Use a slightly higher dose or a shorter ratio'] },
    { id: 'bitter', label: 'Bitter', group: 'taste', direction: 'over', causes: ['Grind too fine', 'Water too hot, especially for dark roasts', 'Brew too long', 'Roast is dark'], fixes: ['Grind one step coarser', 'Lower the temperature by 2 to 3 °C', 'Shorten the steep or pour faster', 'Try a coarser, cooler brew for dark roasts'] },
    { id: 'astringent', label: 'Astringent', group: 'taste', direction: 'over', causes: ['Over-extraction, often from fines', 'Aggressive agitation or stirring', 'Water too hard or too hot', 'Pouring straight down the sides of the filter'], fixes: ['Grind one step coarser', 'Pour more gently, lower kettle', 'Swirl, don\'t stir, after the final pour', 'Try a lower temperature or softer water'] },
    { id: 'hollow', label: 'Hollow', group: 'taste', direction: 'under', causes: ['Under-extraction with high strength', 'Too much water for the dose', 'Grind too coarse', 'Water too low in minerals'], fixes: ['Grind one step finer', 'Reduce the water or raise the dose', 'Use slightly hotter water', 'Add a bit more mineral content to your water'] },
    { id: 'muted', label: 'Muted', group: 'taste', direction: 'freshness', causes: ['Coffee is stale', 'Water is very soft or very hard', 'Roast is old or stored poorly', 'Brew temperature too low'], fixes: ['Use fresher coffee and store it airtight', 'Check your water mineral content', 'Use hotter water', 'Grind just before brewing'] },
    { id: 'weak', label: 'Weak', group: 'strength', direction: 'strength', causes: ['Too much water for the dose', 'Grind too coarse', 'Brew too fast', 'Uneven extraction'], fixes: ['Use less water or more coffee', 'Grind one step finer', 'Slow the pour', 'Swirl, don\'t stir, to even out the bed'] },
    { id: 'strong', label: 'Strong', group: 'strength', direction: 'strength', causes: ['Too much coffee for the water', 'Grind too fine', 'Brew too slow', 'Ratio too tight'], fixes: ['Use more water or less coffee', 'Grind one step coarser', 'Shorten the brew', 'Add a splash of hot water after brewing'] },
    { id: 'silty', label: 'Silty', group: 'taste', direction: 'uneven', causes: ['Too many fines from the grinder', 'Metal filter or worn burrs', 'Grind too fine', 'Rough pouring or stirring'], fixes: ['Sift out fines or try a coarser setting for light roasts', 'Use a paper filter or a double filter', 'Pour more gently', 'Let the cup settle before drinking'] },
    { id: 'papery', label: 'Papery', group: 'taste', direction: 'none', causes: ['Paper filter not rinsed', 'Old or low-quality filter', 'Stale coffee with cardboard notes', 'Filter stored near strong smells'], fixes: ['Rinse the paper with hot water', 'Buy fresh filters and store them sealed', 'Use fresher coffee', 'Try a different brand of filter'] },
    { id: 'clogged', label: 'Clogged filter', group: 'flow', direction: 'over', causes: ['Too many fines', 'Grind too fine', 'Aggressive pouring packing the fines at the bottom', 'Paper of a dense type'], fixes: ['Grind one step coarser', 'Rinse the paper with hot water', 'Pour more gently', 'Sift out fines or try a different filter'] },
    { id: 'slow-drawdown', label: 'Slow drawdown', group: 'flow', direction: 'over', causes: ['Grind too fine', 'Too many fines', 'Water poured too aggressively', 'Dose too high for the brewer'], fixes: ['Grind one step coarser', 'Pour more gently, lower kettle', 'Swirl lightly after the pour to level the bed', 'Reduce the dose slightly'] },
    { id: 'fast-drawdown', label: 'Fast drawdown', group: 'flow', direction: 'under', causes: ['Grind too coarse', 'Dose too low', 'Channeling', 'Uneven grind with many boulders'], fixes: ['Grind one step finer', 'Pour in smaller, slower pulses', 'Use a little more coffee', 'Check your grinder for consistency'] },
    { id: 'channeling', label: 'Channeling', group: 'flow', direction: 'uneven', causes: ['Uneven wetting in the bloom', 'Pouring too forcefully', 'Dry pockets in the bed', 'Cracks forming during drawdown'], fixes: ['Pour more gently, lower kettle', 'Wet all the grounds in the bloom', 'Swirl, don\'t stir, after the final pour', 'Tap and level the bed before you begin'] },
    { id: 'uneven-bed', label: 'Uneven bed', group: 'flow', direction: 'uneven', causes: ['Poor pouring pattern', 'Grounds climbing the wall of the filter', 'Grinder producing mixed sizes', 'Not swirling'], fixes: ['Pour in small circles from the centre outward', 'Swirl, don\'t stir, after the final pour', 'Rinse the paper so it hugs the cone', 'Level the grounds before brewing'] },
    { id: 'dry-clumps', label: 'Dry clumps', group: 'flow', direction: 'uneven', causes: ['Bloom water did not saturate all the grounds', 'Very fresh coffee repelling water', 'Pouring too fast during the bloom', 'Not enough bloom water'], fixes: ['Use about 2–3 times the coffee weight in the bloom', 'Swirl the brewer gently to wet clumps', 'Pour more gently over the dry areas', 'Use a spoon to nudge dry spots if needed'] },
    { id: 'gassy', label: 'Gassy bloom', group: 'flow', direction: 'freshness', causes: ['Very fresh roast with lots of CO2', 'Hot water against fresh coffee', 'Large dose', 'Short rest'], fixes: ['Rest the bag 7 to 14 days off roast', 'Extend the bloom to 45 seconds', 'Pour gently and swirl', 'Grind slightly coarser to accommodate gas'] },
    { id: 'crust-wont-sink', label: 'Crust won\'t sink', group: 'flow', direction: 'none', causes: ['Very fresh coffee with lots of gas', 'Grind too fine', 'Long steep or insufficient agitation', 'Too much coffee'], fixes: ['Break the crust gently with a spoon and skim the foam', 'Wait longer so grounds can sink', 'Grind slightly coarser', 'Rest the bag 7 to 14 days off roast'] },
    { id: 'hard-press', label: 'Hard to press', group: 'flow', direction: 'over', causes: ['Grind too fine', 'Coffee too fresh and gassy', 'Too much coffee', 'Filter paper not seated or clogged'], fixes: ['Grind one step coarser', 'Press more gently and steadily', 'Use slightly less coffee', 'Rinse and seat the paper properly'] }
  ];

  var articles = [
    {
      id: 'extraction-vs-strength', title: 'Strength is not extraction', kicker: 'Two dials people confuse, and why it changes everything.', minutes: 3,
      body: `Most of us say a coffee is "strong" or "weak" and then change something at random. A more useful way to think about brewing is to separate two ideas: **strength** and **extraction**.

## Strength

Strength is how much dissolved coffee is in your cup compared with water. Brewers measure it as TDS, or total dissolved solids. For filter coffee, a rough target is about **1.15–1.45%** TDS. Less than that tastes thin; more can taste heavy. Strength is mostly controlled by your **ratio**: how much coffee you use for how much water.

## Extraction

Extraction yield is how much of the coffee's mass dissolved into the water. A rough target for filter brewing is **18–22%** of the dose. Extraction is controlled by **grind size, water temperature, time and agitation**.

Coffee gives up its flavour in a rough order: acids and fruit first, then sugars and sweetness, then bitter and drying compounds later. Stop too early and you get sour, thin and salty. Go too far and you get bitter, astringent and hollow.

## The brew control chart

Imagine a graph with extraction along the bottom and strength up the side. There is a central region in the middle where coffee tends to taste balanced. Left of it is under-extracted; right of it is over-extracted. Above is strong; below is weak. This idea, often called the brew control chart, shows that you can have a strong, under-extracted cup or a weak, over-extracted one.

## Why this matters at home

- A cup that tastes **sour and thin** is under-extracted. Grind finer, brew hotter or slow down.
- A cup that tastes **bitter and dry** is over-extracted. Grind coarser, brew cooler or shorten the time.
- A cup that tastes balanced but **too intense** can be diluted or the ratio widened without changing extraction.
- A cup that tastes balanced but **too faint** needs a tighter ratio.

Notice that the fixes differ. Changing the ratio changes strength without much change to extraction, while changing grind changes both at once. That is why it helps to name the problem first.

## Targets are guides, not rules

Those percentages are useful starting points, but taste comes first. Some excellent coffees sit outside the typical range, and personal preference matters. Without a refractometer you can still get far: use the sour versus bitter test, adjust one thing at a time, and keep a notebook.

The deeper lesson is that "strong" and "good" are different words. A well-extracted cup at a modest strength can taste richer and sweeter than a heavy, over-extracted one.`
    },
    {
      id: 'reading-a-bag', title: 'How to read a coffee bag', kicker: 'Seven clues, and what each one really tells you.', minutes: 3,
      body: `A good coffee bag is a short story. Once you know the vocabulary, you can read it quickly and decide what to brew.

## Origin and region

The country tells you a lot about the typical flavours, but the region and farm or cooperative tell you more. A named washing station or farm usually means a traceable coffee.

## Producer

Some bags name the farmer, family, cooperative or washing station. That is a good sign of transparency. It also lets you follow the producer from year to year.

## Variety

Varieties like Gesha, Bourbon, SL28 or Caturra have tendencies, though growing conditions and processing matter just as much. Treat variety as a clue, not a guarantee.

## Process

Washed coffees tend to be clean and bright; naturals lean sweeter and fruitier; honey sits in between. Experimental processes such as anaerobic fermentation can be intense. If a bag says co-fermented or infused, ask what was added.

## Altitude

Higher altitude generally means slower ripening, denser beans and more acidity and complexity. It is useful context, but a number alone does not make a coffee good.

## Roast date

This is the most useful number on the bag. A "best before" date can be vague, while a roast date tells you exactly how old the coffee is. Look for coffee roasted within the last few weeks.

## Tasting notes

The notes on the bag are a roaster's honest shorthand, not a promise. They are a hint about what a skilled taster found, not what you will find. Your tongue may find different notes, and that is fine. If you taste something else, you are not wrong.

## What to ask

- When was this roasted?
- What brew recipe do you suggest?
- Is it a washed or natural lot?
- Which farm or cooperative produced it?

## Put it together

Imagine a bag that says: Ethiopia, Guji, washed, 74110, 2,000 m, roasted 10 days ago, notes of jasmine and peach. You can predict a light, floral, tea-like cup that probably likes a slightly finer grind and hotter water.

Over time you will learn which words on a bag predict a cup you love. Keep a notebook, and record the bag details next to your tasting notes. That is how a pile of labels becomes a personal map.`
    },
    {
      id: 'rest-and-freshness', title: 'Rest, degassing and freshness', kicker: 'Why the best coffee is rarely the freshest, or the oldest.', minutes: 3,
      body: `Coffee changes as soon as it leaves the roaster. Two forces matter most: **degassing** and **staling**.

## Degassing

Roasting traps carbon dioxide inside the beans. For days after roasting, the beans slowly release it. This is why a bag has a one-way valve, and why very fresh coffee blooms violently and can taste sharp, fizzy or uneven.

Too much CO2 pushes water away from the grounds, which makes extraction less predictable. Resting the coffee lets that gas escape and the brew behaves more evenly.

## How long should you rest?

Rough guidelines:

- **Espresso** often needs more rest than filter.
- **Light roasts** are dense and gassy, and many people find they taste best from about **7 to 30 days** off roast.
- **Darker roasts** degas faster and can taste good sooner.

These are only starting points. Every coffee is different, so taste across the weeks and see what you prefer.

## Staling

After the peak, aromas fade, sweetness dulls and flavours turn flat, papery or cardboard-like. Oxygen, heat, light and moisture speed this up. Whole beans last longer than ground coffee, because grinding exposes far more surface area.

## Storing coffee

- Keep beans in an airtight container or the original bag, rolled and clipped.
- Store them in a cool, dark place.
- Avoid the fridge, which brings moisture and odours.
- Freeze only if you need to. Divide into small portions, seal them well, and thaw sealed before opening.
- Grind just before brewing.

## Reading the roast date

Look for a roast date rather than a best-before date. If a coffee is a few days off roast and bloom is bubbly and chaotic, give it a longer bloom, a slightly coarser grind, or just wait a few days.

## A simple experiment

Buy a bag and brew the same recipe at day 5, day 10, day 20 and day 30. Write down what changes. You may find a sweet spot you like, and you will learn how your taste connects to freshness.

Freshness is not a competition. A coffee two weeks off roast, brewed well, often beats a three-day-old coffee brewed in a hurry.`
    },
    {
      id: 'grind-and-flow', title: 'Grind, fines and flow', kicker: 'Your brew speaks in drawdown time. Learn to listen.', minutes: 3,
      body: `Grind size is the biggest lever you have. It changes the surface area exposed to water and the resistance the water meets on its way through.

## Finer means more extraction

Smaller particles have more surface area, so water dissolves more of them in the same time. Finer grinds also slow the flow, adding even more contact time. That is why going finer makes a cup stronger and, eventually, bitter.

## What are fines?

Grinders never produce perfectly even particles. The tiny dusty pieces are called **fines**, and the large chunks are called boulders. Fines extract quickly and can wash into the bottom of the filter, slowing flow. A moderate amount helps body and sweetness; too many lead to bitterness, astringency and a clogged paper.

## Why paper clogs

Fines settle and pack against the paper, blocking the pores. A hard, direct pour can drive them there. Light roasts and fresh coffee can add to the problem. When the filter clogs, water sits in the bed too long and the cup over-extracts.

## Drawdown as a diagnostic

The **drawdown** is how long the water takes to pass through the bed. It tells you a lot:

- Very slow drawdown: grind likely too fine, or the bed is clogged.
- Very fast drawdown: grind may be too coarse, or water is channelling through cracks.
- Bed drains unevenly or leaves a crater: poor pouring or uneven bed.

Write down the total time with each brew. Over time, you will notice that a certain time range goes with the cups you like.

## Practical habits

- Pour more gently and lower the kettle.
- Rinse the paper to help it seat and to remove paper taste.
- Swirl, don't stir, after the final pour to flatten the bed.
- Try a slightly coarser grind if the paper clogs.
- Sift out fines if you want a cleaner cup.

## Grinder quality matters

Burr grinders produce more consistent particles than blade grinders. Better burrs reduce the amount of fines and boulders, which means cleaner flavour and more predictable flow. You do not need to spend a fortune, but a decent burr grinder is the best upgrade in most kitchens.

Treat each brew like a small experiment. If you grind a notch finer and the drawdown grows by 20 seconds, you have just learned how your setup responds.`
    },
    {
      id: 'the-bloom', title: 'The bloom, explained', kicker: 'That puffy first pour is doing real work.', minutes: 3,
      body: `The bloom is the first, small pour on your coffee, and the swelling bed that follows. It looks like a ritual, and it is also practical.

## What is happening?

Freshly roasted coffee holds carbon dioxide. When hot water hits the grounds, the gas escapes, and the bed puffs up and bubbles. The more recently the coffee was roasted, the more dramatic the show.

## Why bloom?

The gas can push water away from the coffee and cause uneven extraction. By pre-wetting the grounds, you let the gas escape and give the bed time to saturate evenly before the main pour.

A good bloom also helps you see the bed. If a patch of grounds stays dry, you need to wet it. If the bloom barely rises, the coffee may be old.

## How much water?

A common starting point is about **2 to 3 times the weight of the coffee**. For 20 g of coffee, that is 40–60 g of water. Pour enough to wet all the grounds without drowning them.

## How long?

About **30 to 45 seconds** is typical. Very fresh coffee, or a light roast, can benefit from a bit longer. Older coffee needs less.

## Swirl

After pouring the bloom water, give the brewer a gentle swirl. This helps wet any dry clumps and flattens the bed so the main pour sees an even surface.

## Troubleshooting

- **Dry clumps** after the bloom: pour more gently on those areas, or swirl.
- **Violent bubbling and a domed bed**: the coffee is very fresh. Extend the bloom or rest the bag a few more days.
- **No bloom at all**: the coffee may be stale.
- **The bed drains during the bloom**: the grind may be too coarse.

## Does it matter in every method?

In immersion brewing like a French press, the equivalent is the crust and the early agitation. In AeroPress, a short bloom can help, especially with fresh coffee.

Think of the bloom as a handshake with the coffee. It tells you how fresh it is, whether your grind is sensible and whether your pour is gentle. It costs 30 seconds and gives you information every time.`
    },
    {
      id: 'water', title: 'Water is most of your cup', kicker: 'Ninety-eight per cent of what you drink is water, so it deserves attention.', minutes: 3,
      body: `A cup of filter coffee is roughly 98% water. The minerals in that water shape how well it extracts and how the coffee tastes.

## What matters

Two ideas dominate:

- **Hardness** is mostly dissolved calcium and magnesium. These help water extract flavour compounds from coffee.
- **Alkalinity** (or buffer) is mostly bicarbonate. It neutralizes acidity.

## Too soft

Very soft water, like distilled or heavily filtered water, has little to grab flavour. Coffee can taste flat, thin or sharp, and the cup may feel empty.

## Too hard or too alkaline

High alkalinity buffers acids, which can mute the bright, fruity notes and leave a chalky, flat cup. Hard water also creates scale in your kettle and equipment.

## Aiming for balance

Many specialty brewers aim for moderate hardness with low to moderate alkalinity. Exact targets vary, and people debate them. A common rough range is a total hardness somewhere in the neighbourhood of 50–100 ppm and alkalinity of about 30–50 ppm, but treat these as starting points rather than rules.

## Practical steps

- **Taste your tap water.** If it tastes good, it is probably a decent start. If it smells of chlorine, filter it.
- **Use a carbon filter** to remove chlorine and odours.
- **Try bottled spring water** as a comparison. Choose a low-mineral one and compare.
- **Use a recipe for mineral additions** if you want to build your own water. Many people use a few drops of a magnesium and bicarbonate solution or a pre-measured packet.
- **Descale your kettle** regularly.

## A simple test

Brew the same coffee, with the same recipe, using two different waters side by side. If one tastes brighter, sweeter or cleaner, you've found a variable worth keeping.

## Temperature matters too

Water temperature changes how fast flavours extract. Light roasts typically like hotter water, around 94–96 °C. Dark roasts prefer cooler water, closer to 88–92 °C.

If a coffee tastes dull no matter what you do to the grind and ratio, check the water. It is one of the least glamorous, most powerful variables in your kitchen.`
    },
    {
      id: 'tasting-like-a-cupper', title: 'Tasting like a cupper', kicker: 'Slurp, wait, compare. A simple method professionals use.', minutes: 3,
      body: `Cuppers are professional tasters who evaluate coffee in a standardized way. You can borrow their habits at home, with no special equipment.

## Slurp

Take a spoonful of coffee and slurp it sharply. It sounds rude, but it sprays the coffee across your palate and pushes aroma to your nose. You'll notice flavours you miss with a gentle sip.

## Let it cool

Coffee changes as it cools. At high temperatures you taste mostly bitterness and heat. As it cools, sweetness, acidity and flavour become clearer. Taste hot, warm and cool, and note how the cup changes.

## Compare side by side

Tasting two or three coffees next to each other is the fastest way to learn. A difference you cannot name alone becomes obvious in a pair. Try a washed and a natural, or two roast levels, or two origins.

## A simple order to follow

1. **Aroma.** Smell the dry grounds, then the wet grounds, then the cup.
2. **Flavour.** What do you taste? Start broad, like fruity, floral, sweet or nutty.
3. **Acidity.** Is it bright, juicy, sharp or dull? Acidity is a quality, not a flaw.
4. **Body.** How does it feel: thin, silky, creamy, heavy?
5. **Finish.** What lingers? Does it fade quickly or last, and is it sweet or dry?

## Use the flavour wheel

The wheel moves from general to specific, from the centre outwards. Start with the family, like fruity. Then narrow, like citrus. Then name a note, like lemon or grapefruit. You do not need to find the perfect word. Getting to the family is already a success.

## Be honest

Do not feel pressure to taste what the bag says. Write what you find, even if it is odd. "Toast and wet leaves" is a perfectly good note.

## Keep a record

Write down the date, coffee, recipe and what you tasted. Even a line or two adds up. After a few weeks you will see patterns in what you like.

## Set the scene

- Use clean cups and fresh water.
- Rinse your palate with water between samples.
- Taste in a quiet place without strong smells.

You don't need a cupping table. A couple of mugs, a spoon and a bit of curiosity will take you a long way.`
    },
    {
      id: 'dialling-in', title: 'Dialling in, one variable at a time', kicker: 'The slow way is the fast way.', minutes: 3,
      body: `When a cup is not right, it is tempting to change everything: grind, temperature, pour pattern and ratio at once. Then you cannot tell what worked. The better habit is to change **one variable at a time**.

## Start with a reference

Pick a simple recipe and stick with it for a few brews. For a V60, that might be 15 g of coffee to 250 g of water at 95 °C, with a medium grind and a total time near three minutes. This is your baseline.

## Change the grind first

Grind is the most powerful lever and easiest to adjust. Make a **small step**, one setting at a time, and brew again.

- Cup tastes sour or thin: grind finer.
- Cup tastes bitter or dry: grind coarser.

## Then adjust the others

Once the grind is close, other variables become useful.

- **Temperature:** hotter for light roasts, cooler for dark.
- **Ratio:** tighter for a stronger cup, wider for a lighter one.
- **Pour:** slower, gentler pours for cleaner cups.
- **Agitation:** swirling can help even out the bed.

## Small steps

If a change is too big, you may swing from sour to bitter and miss the sweet spot. Small steps let you land on it.

## Keep a notebook

Record the coffee, grind setting, dose, water, temperature, time and your impressions. Even a line is enough. It turns guessing into learning, and it lets you return to a good cup.

## Taste before you decide

Taste the coffee when it is warm, then cooler. A cup that tastes sour hot might taste sweet at room temperature, and the other way round.

## When the grinder is the limit

If every setting tastes odd, consider your grinder. Inconsistent particles make it hard to dial in. Try sifting, or experiment with a different brewer.

## Know when to stop

When the cup is sweet, clear and balanced, stop adjusting. A good-enough cup you can repeat is better than a perfect cup you can't.

Brewing is a conversation with the coffee. Change one thing, listen and respond.`
    },
    {
      id: 'talking-to-your-roaster', title: 'Talking to your roaster', kicker: 'How to give feedback that earns you better coffee.', minutes: 3,
      body: `Roasters love hearing from customers, and a good conversation can lead to better coffee, helpful tips and new discoveries. The trick is to be specific.

## Share your recipe

Tell them how you brew. "I use a V60, 15 g to 250 g, at 95 °C with a medium-fine grind" gives more information than "I make pour over". Roasters can then suggest changes that actually apply.

## Mention days off roast

The roast date matters. Say "I brewed it nine days after roasting" so they know the coffee's age. Some coffees need more rest, and this helps them advise you.

## Describe what you tasted

Even rough words help. "It was juicy and sweet like orange, then a little dry at the end" is more useful than "I liked it". If you don't know a flavour word, compare it to something familiar.

## Say what surprised you

Surprises are valuable. "I expected berries but got more tea" tells the roaster what comes across and what does not. It also helps you learn.

## Ask good questions

- What recipe do you recommend for this coffee?
- How would you describe the process?
- Is there a similar coffee you'd suggest next?
- What do you taste in the cup?

## Make compliments land

A compliment with detail is far more meaningful than a general one. "The finish on the Kenyan lasted for ages and tasted like blackcurrant tea" tells the roaster what worked.

## Share problems kindly

If a coffee was not to your liking, say so without blame. "I found it sour, even when I ground finer" gives the roaster something to work with. They may suggest a different recipe or a different coffee.

## Be patient

Roasters are busy people, but they often like helping. Ask, listen and take notes.

## Return the favour

If you try a tip and it works, tell them. They'll enjoy hearing that their advice paid off, and you will build a relationship that benefits both of you.

Good communication turns a purchase into a collaboration. You get better coffee, and the roaster gets better information.`
    },
    {
      id: 'building-a-palate', title: 'Building a palate', kicker: 'Taste is a skill, and you train it by paying attention.', minutes: 3,
      body: `Nobody is born with a perfect palate. Tasting is a skill built on attention, vocabulary and comparison, and anyone can improve.

## Taste deliberately

Take a moment with common foods: a lemon, a ripe peach, dark chocolate, honey, black tea. Smell them, taste them, and notice how they feel in your mouth. These become reference points that you can look for in coffee.

## Name the family first

If you're not sure whether something is "blackcurrant" or "cherry", start with the family. Is it fruity, floral, sweet, nutty, spicy or roasted? Then narrow down. Even landing on "fruity" is progress.

## Use comparisons

Taste coffees side by side. A washed Ethiopian next to a natural, or a Kenyan next to a Brazilian. Differences stand out in pairs. You'll build a mental map of what each style does.

## Separate the senses

Coffee flavour has several layers:

- **Aroma:** what you smell.
- **Taste:** sweet, sour, bitter, salty, umami, which happen on your tongue.
- **Mouthfeel:** body, texture and dryness.
- **Aftertaste:** what lingers.

Try isolating each. Pinch your nose and sip, then release and notice how much flavour returns. It shows how much comes through smell.

## Keep a vocabulary

Write down words that fit. If a note reminds you of something personal, like your grandmother's kitchen, write it down too. Personal words are memory aids.

## Revisit coffees

Tasting the same coffee as it cools, or on different days, trains you to notice change. You'll learn what a coffee is doing, not just what it is.

## Be patient and curious

Palates develop over months. Do not worry if your notes differ from the bag. Over time, you'll find that your words and the roaster's start to overlap.

## Taste outside coffee

Try wine, tea, fruit, spices and chocolate with the same attention. The skill transfers. It also makes meals more interesting.

## Share

Taste with friends and compare notes. Hearing someone else describe the same cup is one of the best ways to find words you did not have.

A trained palate is simply a well-used one. Pay attention and the flavours will start to show up.`
    }
  ];

  window.KB = {
    version: 1,
    grindDescriptors: grindDescriptors,
    shopGrinds: shopGrinds,
    flavours: flavours,
    noteAliases: noteAliases,
    origins: origins,
    processes: processes,
    varieties: varieties,
    roastLevels: roastLevels,
    methods: methods,
    issues: issues,
    articles: articles
  };
})();
