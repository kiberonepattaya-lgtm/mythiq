import type { DeepDive } from './types'

const dd = (
  context: string,
  surprising: string,
  keyPoints: [string, string, string],
  related?: string[],
): DeepDive => (related ? { context, surprising, keyPoints, related } : { context, surprising, keyPoints })

export const DEEP_DIVES: Record<string, DeepDive> = {
  // ───────────────────────────── SPACE ─────────────────────────────
  'venus-day-year': dd(
    "Venus is wrapped in thick clouds, so its spin could not be timed by eye. Radar can see through the clouds, and NASA's Magellan orbiter mapped the surface in the early 1990s, which gave scientists precise rotation figures. Its axis is tilted about 177 degrees, which is why it appears to spin backwards compared with most planets.",
    "Later measurements, including from ESA's Venus Express, differed from Magellan's by several minutes, which suggests the length of a Venus day is not perfectly constant. The thick atmosphere may be pushing on the planet and slightly changing its spin.",
    [
      "Rotation: about 243 Earth days (retrograde)",
      "Orbit: about 225 Earth days around the Sun",
      "Surface temperature around 465 °C, hotter than Mercury",
    ],
    ['saturn-floats', 'olympus-mons'],
  ),
  'neutron-teaspoon': dd(
    "Neutron stars are the leftover cores of massive stars that exploded as supernovae. The first one was spotted in 1967 by Jocelyn Bell Burnell as a pulsar, a source of radio blips so regular they were jokingly labelled 'LGM' (little green men) at first. Their extreme density is worked out from their measured mass and size.",
    "A typical neutron star is only about 20 km across but holds more mass than the Sun, and some pulsars spin hundreds of times every second. In 2017 telescopes and gravitational-wave detectors watched two neutron stars collide and saw gold-and-platinum-type elements being forged.",
    [
      "Typical size: about 20 km across",
      "Mass: roughly 1.4 to 2 times the Sun",
      "Discovered as pulsars in 1967 (Bell Burnell and Hewish)",
    ],
    ['sun-photon-delay'],
  ),
  'voyager-light-day': dd(
    "Voyager 1 and 2 were launched in 1977 to use a rare alignment of the outer planets. Their signals are caught by the giant dishes of NASA's Deep Space Network, and the distance is calculated from how long a radio message takes to make a round trip. Voyager 1 entered interstellar space in 2012, when its instruments detected the plasma around it change.",
    "Voyager 2 actually launched first, in August 1977, even though it has the higher number. Each probe also carries a Golden Record of sounds and images from Earth, in case anyone ever finds it.",
    [
      "Launched 5 September 1977",
      "Speed: about 17 km/s relative to the Sun",
      "Radio transmitter power: roughly 23 watts",
    ],
    ['apollo-computer', 'sun-photon-delay'],
  ),
  'sun-photon-delay': dd(
    "Energy in the Sun is made by fusion in a core of about 15 million degrees Celsius. In the dense plasma around the core, light cannot go straight out; it is absorbed and re-emitted again and again, each time in a random direction. That is why the estimates of the trip time are so wide, from roughly ten thousand to over a hundred thousand years.",
    "Neutrinos made in the same fusion reactions barely interact with matter, so they escape the Sun almost at once and reach Earth in about 8 minutes. Detecting them lets scientists check what is happening in the Sun's core right now.",
    [
      "Sun to Earth by direct flight: about 8 minutes 20 seconds",
      "Core to surface: roughly 10,000 to over 100,000 years",
      "Core temperature: about 15 million °C",
    ],
    ['voyager-light-day'],
  ),
  'moon-footprints': dd(
    "Twelve astronauts walked on the Moon across six Apollo landings between 1969 and 1972. The Moon has no air or liquid water, so nothing washes or blows the prints away. NASA's Lunar Reconnaissance Orbiter has photographed the landing sites from orbit and still shows the astronaut tracks and equipment.",
    "The orbiter's pictures show the shadows of flags still standing at five of the six sites; the Apollo 11 flag was probably knocked over by the lander's engine when it left. Meteorites do hit the surface all the time, so the footprints will not last forever, just a very long time.",
    [
      "Apollo 11 landed 20 July 1969",
      "Last crewed landing: Apollo 17, December 1972",
      "Wear comes mainly from micrometeorite impacts",
    ],
    ['apollo-computer'],
  ),
  'galaxy-count': dd(
    "Astronomers cannot count galaxies one by one. They take deep images, like the 1995 Hubble Deep Field, which found thousands of galaxies in a tiny patch of sky, then scale up to the whole sky and try to account for galaxies too faint to see. The answer depends heavily on how many small, dim galaxies exist in the early universe.",
    "A 2016 study put the total near two trillion by assuming early galaxies were far more numerous and later merged into bigger ones, while work using New Horizons data in 2021 was reported as pointing to a much smaller number. Nobody has an agreed count.",
    [
      "Hubble Deep Field: December 1995 images",
      "2016 estimate: about 2 trillion galaxies",
      "Observable universe: about 93 billion light-years across",
    ],
    ['voyager-light-day'],
  ),
  'saturn-floats': dd(
    "Saturn's density is found by dividing its mass, measured from the orbits of its moons and spacecraft, by its volume. The result is lower than water because most of the planet is hydrogen and helium gas, with only a small rocky core deep inside. NASA's Cassini spacecraft studied it for 13 years until it dived into the planet on purpose in September 2017.",
    "Saturn's rings span hundreds of thousands of kilometres but are often only tens of metres thick, which makes them proportionally thinner than a sheet of paper. Saturn also spins fast, with a day of just over 10 hours, which flattens it noticeably at the poles.",
    [
      "Average density: about 0.69 g/cm³ (water is 1.0)",
      "Cassini orbited Saturn from 2004 to 2017",
      "Equatorial diameter about 116,000 km",
    ],
    ['venus-day-year', 'olympus-mons'],
  ),
  'olympus-mons': dd(
    "Olympus Mons is a shield volcano, built from runny lava that spread out in thin layers rather than piling steeply. It was first noticed in 1971, when NASA's Mariner 9 arrived at Mars during a planet-wide dust storm and the volcano tops were the only features poking above the dust. Mars is cooler, has lower gravity, and its crust does not slide around like Earth's, so lava kept stacking in one place.",
    "The average slope is only a few degrees, so a person standing on its flank would have no sense of being on a mountain. The summit has a cluster of collapsed craters, called a caldera, that is about 80 km wide.",
    [
      "Height: about 22 km, around 2.5 times Everest",
      "Width: roughly 600 km",
      "Mars gravity is about 38% of Earth's",
    ],
    ['chimborazo'],
  ),
  'space-smell': dd(
    "You cannot smell space itself, because there is no air to carry molecules to your nose. The smell is only noticed after astronauts return to the airlock and take their helmets off, when material stuck to suits and tools is released into the cabin air. The descriptions are first-hand accounts, not lab measurements.",
    "NASA commissioned a chemist in 2008 to recreate the smell for astronaut training so that they would know what to expect. Separately, radio astronomers found ethyl formate, a chemical that gives raspberries part of their flavour, in a giant dust cloud near the centre of our galaxy.",
    [
      "Described as hot metal, welding fumes or seared steak",
      "Smelled only after returning inside, never in vacuum",
      "Ethyl formate detected in Sagittarius B2 (2009)",
    ],
    ['moon-footprints'],
  ),

  // ───────────────────────────── SCIENCE ─────────────────────────────
  'banana-radioactive': dd(
    "Potassium is an essential nutrient, and about 0.012% of all natural potassium is radioactive potassium-40, with a half-life of around 1.25 billion years. Your body keeps its potassium level steady, so eating more bananas does not build up extra radiation in you. The banana equivalent dose is a teaching tool for comparing very small doses.",
    "A person receives a few thousand microsieverts a year from natural background radiation, tens of thousands of times a banana's dose. Brazil nuts are also mildly radioactive, mainly because of traces of radium they take up from the soil.",
    [
      "Potassium-40: about 0.012% of natural potassium",
      "Half-life: roughly 1.25 billion years",
      "One banana: around 0.1 microsieverts",
    ],
  ),
  'honey-chemistry': dd(
    "Honey is mostly sugar, with only about 17% water, so microbes lose water to it and cannot grow. It is also acidic, with a pH around 4, and bees add an enzyme that produces small amounts of hydrogen peroxide when honey is diluted. Properly sealed honey stays safe for a very long time.",
    "Honey should never be given to babies under one year old, because it can carry spores of the bacterium that causes infant botulism. Medical-grade honey is also used in some wound dressings.",
    [
      "Water content about 17% to 18%",
      "pH roughly 3.5 to 4.5",
      "Not for infants under 12 months",
    ],
    ['strawberry-banana'],
  ),
  'mpemba': dd(
    "In 1963 Erasto Mpemba, a Tanzanian schoolboy, noticed that a hot ice-cream mixture froze before a cold one. He later published a paper with physicist Denis Osborne in 1969. Aristotle, Francis Bacon and Descartes had all written about similar observations centuries earlier.",
    "In 2016 two Cambridge researchers ran careful experiments and could not reproduce the effect, arguing earlier results depended on how temperature and freezing were defined and measured. A later experiment on tiny beads in liquid showed a related effect under controlled conditions, so the idea is not dead, but its status for ordinary water is genuinely unresolved.",
    [
      "Named after Erasto Mpemba, 1963",
      "Proposed causes: evaporation, convection, dissolved gases",
      "Burridge and Linden (2016) questioned the effect",
    ],
    ['triple-point'],
  ),
  'glass-flows-myth': dd(
    "Glass is an amorphous solid: its atoms are disordered like a liquid's, but locked in place. Old window panes were often made by spinning molten glass into a disc, which gave uneven thickness, and builders tended to install the thicker edge at the bottom for stability. The evidence against flow is that much older glass objects, like Roman glassware, show no sign of sagging.",
    "The calculation by Edgar Zanotto showed that, for the glass to flow noticeably at room temperature, it would take many orders of magnitude longer than the age of the universe, about 13.8 billion years. The 'glass is a liquid' idea simply is not supported.",
    [
      "Zanotto's paper: American Journal of Physics, 1998",
      "Medieval panes were made by spinning (crown glass)",
      "Antique lenses keep their precise shape for centuries",
    ],
    ['fulgurite'],
  ),
  'microbes-cells': dd(
    "The old 10-to-1 figure traced back to a rough estimate from the early 1970s and was repeated for decades without being checked. In 2016 researchers Ron Sender, Shai Fuchs and Ron Milo recalculated it from measurements of the gut, mostly the colon, and from blood-cell counts. Most of the bacteria live in the large intestine.",
    "Although the numbers are about equal, bacteria are tiny, so they add up to only around 0.2 kg in a typical adult. Most human cells by count are red blood cells, but they make up a small part of your body's mass.",
    [
      "About 38 trillion bacteria versus 30 trillion human cells",
      "Bacterial mass: roughly 0.2 kg",
      "Old '10 to 1' figure dates from the 1970s",
    ],
    ['human-glow'],
  ),
  'lightning-rate': dd(
    "Lightning is counted from space by optical sensors on satellites and by networks of ground detectors that pick up its radio pulses. The count includes flashes inside and between clouds as well as strikes to the ground. Most lightning happens over land in the tropics, where warm air rises into big thunderstorms.",
    "Thunder is the shock wave from air heated almost instantly to about 30,000 K and expanding explosively. Venezuela's Lake Maracaibo and parts of the Congo basin are among the most lightning-intense places on Earth.",
    [
      "About 1.4 billion flashes per year worldwide",
      "Channel temperature around 30,000 K",
      "Sun's visible surface: roughly 5,800 K",
    ],
    ['fulgurite'],
  ),
  'triple-point': dd(
    "Pure water at exactly this pressure and temperature can sit as solid, liquid and gas at the same time. Scientists use sealed 'triple point cells' to calibrate thermometers because the temperature is so repeatable. The kelvin was defined as 1/273.16 of this temperature until the definition changed on 20 May 2019.",
    "Mars's thin atmosphere has a surface pressure close to water's triple-point pressure, which is one reason liquid water is hard to keep stable there. Since 2019 the kelvin is defined using the Boltzmann constant instead.",
    [
      "273.16 K (0.01 °C)",
      "Pressure: 611.657 pascals",
      "Kelvin redefined on 20 May 2019",
    ],
    ['mpemba'],
  ),
  'paper-fold-moon': dd(
    "The doubling is simple exponential growth: 2 multiplied by itself 42 times is about 4.4 trillion. The real limit comes from the paper getting thicker faster than its folded area shrinks, and from the bend itself wasting length. For decades, people believed that folding paper more than 7 times was impossible.",
    "Britney Gallivan was a high-school student when she worked out a formula for the length of paper needed and then folded a 1.2 km roll of toilet paper 12 times in 2002. Her formula shows why each extra fold needs far more paper than the last.",
    [
      "Moon distance: about 384,400 km",
      "42 folds of 0.1 mm paper: about 440,000 km",
      "Gallivan's record: 12 folds, January 2002",
    ],
    ['chess-atoms'],
  ),
  'helium-sun': dd(
    "Helium was found by spectroscopy: every element glows with its own pattern of colours. During the solar eclipse of August 1868, astronomers including Pierre Janssen saw a bright yellow line that matched no known element, and Norman Lockyer and Edward Frankland proposed a new element. In 1895 William Ramsay found the same line coming from gas released by a uranium mineral.",
    "Lockyer and Frankland ended the name with '-ium' because they assumed it was a metal. It is actually a gas, and the second most common element in the universe.",
    [
      "Spectral line seen in 1868",
      "Isolated on Earth by William Ramsay in 1895",
      "Liquid helium boils at about 4.2 K, used to cool MRI magnets",
    ],
    ['sun-photon-delay'],
  ),

  // ───────────────────────────── ANIMALS ─────────────────────────────
  'octopus-hearts': dd(
    "Two of the hearts pump blood past the gills, and the third pushes the freshly oxygenated blood to the rest of the body. Hemocyanin turns blue when it binds oxygen and is efficient in cold, low-oxygen seawater, which suits many octopuses. Because the body heart stops during swimming, swimming is tiring for the animal.",
    "Roughly two-thirds of an octopus's neurons are in its arms rather than its head, so each arm can act somewhat independently. Octopuses also live fast and die young, usually within a few years.",
    [
      "3 hearts, 8 arms",
      "Copper-based hemocyanin instead of iron-based hemoglobin",
      "About 500 million neurons, most in the arms",
    ],
    ['giant-squid-filmed'],
  ),
  'wombat-cubes': dd(
    "Patricia Yang and David Hu at Georgia Tech studied the intestines of wombats that had died by accident. They found that sections of the intestine wall stretch differently, which squeezes the drying material into corners. The work was first presented in 2018 and published in Soft Matter in 2021.",
    "Wombats leave the cubes on logs and rocks, probably as scent markers, and the cube shape stops them rolling away. The research won an Ig Nobel Prize in 2019, awarded for science that makes people laugh and then think.",
    [
      "Researchers: Patricia Yang and David Hu, Georgia Tech",
      "Published in Soft Matter, 2021",
      "Ig Nobel Prize in Physics, 2019",
    ],
  ),
  'tardigrade-space': dd(
    "Tardigrades are microscopic animals, usually under 1 mm long, first described in 1773 and found from mountain moss to deep sea mud. When their habitat dries out they curl into a dry 'tun', shut down their metabolism and wait for water. In the 2007 FOTON-M3 experiment, they were carried to orbit on a Russian capsule.",
    "In that experiment, vacuum alone did not stop them, but the full solar ultraviolet radiation killed most; only a few survived that combination. Researchers have since identified a protein called Dsup in one species that helps protect DNA from radiation damage.",
    [
      "FOTON-M3 mission, 2007",
      "Adult size: roughly 0.5 mm at most",
      "More than 1,000 species known",
    ],
    ['immortal-jellyfish'],
  ),
  'immortal-jellyfish': dd(
    "Turritopsis dohrnii is a tiny hydrozoan, only about 4 to 5 mm wide, first described in the Mediterranean. Its cells can change type, a process called transdifferentiation, turning the adult medusa back into a polyp colony. The reversal was observed in the lab in the 1990s.",
    "A 2022 genome study found it has unusually many genes for DNA repair and protection of chromosome ends. It is probably also spread around the world on ships, but in nature most still die from predators or disease.",
    [
      "Bell size about 4.5 mm",
      "Life stages: medusa to polyp and back",
      "Genome published in 2022",
    ],
    ['tardigrade-space'],
  ),
  'crow-faces': dd(
    "John Marzluff's team at the University of Washington began the mask experiments in Seattle in 2006. They wore a mask while trapping and banding crows, then walked the same routes later in a different mask and compared reactions. Crows scolded and mobbed the 'dangerous' mask far more, and many crows that had never been caught joined in.",
    "Crows are among the most intelligent birds. A 2016 study found that songbirds and parrots pack more neurons into their forebrains than many mammals of the same brain size, which may help explain such memory.",
    [
      "Experiment began in 2006 in Seattle",
      "Cornfield et al. brain study: PNAS, 2012",
      "New Caledonian crows make hooked tools",
    ],
    ['elephant-names'],
  ),
  'mantis-shrimp': dd(
    "Patek and colleagues filmed the peacock mantis shrimp with high-speed cameras and published the results in Nature in 2004. The club is released from a spring-like structure that stores energy and then snaps free, so the strike is faster than muscles alone could manage. The cavitation bubbles collapse and make a second impact on the prey.",
    "Mantis shrimp eyes have around 12 to 16 types of colour-detecting cells, compared with three in humans. Aquarium keepers learned the hard way that some species can crack glass tanks.",
    [
      "Strike speed: about 23 m/s",
      "Peak force around 1,500 newtons",
      "Strike takes only a few thousandths of a second",
    ],
    ['pistol-shrimp'],
  ),
  'otter-pocket': dd(
    "Sea otters are one of the few mammals that use tools. They float on their backs and break shellfish open against a rock resting on their chest. The pouch lets them keep a rock and a catch while diving for more food.",
    "Sea otters have no blubber and rely on fur that can have up to roughly a million hairs per square inch, the densest of any animal. They eat about a quarter of their body weight each day to stay warm, and by eating sea urchins they protect kelp forests.",
    [
      "Fur: up to about a million hairs per square inch",
      "Eats around 25% of body weight daily",
      "Keystone species for kelp forests",
    ],
    ['crow-faces'],
  ),
  'pistol-shrimp': dd(
    "The shrimp cocks a special claw like a hammer and then releases it, which squirts a jet of water at about 25 m/s. The jet drops the local pressure so low that water vapour bubbles form and violently collapse. Versluis' group filmed this in 2000, and Lohse's team in 2001 detected the tiny flash of light.",
    "Large groups of snapping shrimp are so noisy that submarines in World War II used the din as cover against sonar. The shrimp often share burrows with gobies, a small fish that acts as a lookout.",
    [
      "Water jet speed around 25 m/s",
      "Bubble collapse reaches several thousand degrees",
      "Published in Science (2000) and Nature (2001)",
    ],
    ['mantis-shrimp'],
  ),
  'elephant-names': dd(
    "Researchers recorded rumbles from elephants in Amboseli National Park and Samburu in Kenya. A machine-learning model could predict which elephant a call was addressed to, and when the team played back a call meant for a particular elephant, that animal answered faster and more strongly. The study was published in Nature Ecology & Evolution in 2024.",
    "Dolphins and parrots invent names by imitating the calls of others, but the elephants' names do not seem to copy the receiver's own voice, so they appear to be more like arbitrary labels as human names are. Their low rumbles can carry for kilometres.",
    [
      "Published in 2024, Kenyan elephants",
      "Elephants responded more to calls addressed to them",
      "Gestation lasts about 22 months",
    ],
    ['crow-faces'],
  ),

  // ───────────────────────────── PSYCHOLOGY ─────────────────────────────
  'dunning-kruger': dd(
    "In the 1999 study at Cornell, volunteers took tests of humour, grammar and logic and then estimated how they did. The worst performers, in the bottom quarter, scored around the 12th percentile but guessed they were around the 62nd. Later critics showed that statistical effects like regression to the mean, plus the general tendency to rate ourselves as above average, can produce a similar pattern.",
    "The famous 'Mount Stupid' graph with a peak of confidence is not from the original paper. The study's authors won an Ig Nobel Prize in 2000, and the research is better summarized as 'people are not great at judging their own skill', not 'stupid people think they are geniuses'.",
    [
      "Published in 1999 as 'Unskilled and Unaware of It'",
      "Bottom quartile: about 12th percentile actual, 62nd guessed",
      "Ig Nobel Prize in Psychology, 2000",
    ],
    ['power-pose'],
  ),
  'spotlight-effect': dd(
    "In the Cornell study, a student was sent into a room of peers wearing a T-shirt with Barry Manilow's face, which most students found embarrassing. The wearers guessed that about half the people would notice, but only about a quarter did. Gilovich and colleagues found the same pattern with other embarrassing situations, such as saying something silly in a group.",
    "A related idea is the illusion of transparency: we think our nervousness shows far more than it does. Knowing this helps people calm down before giving a talk.",
    [
      "Gilovich, Medvec and Savitsky, 2000",
      "Predicted 50% would notice, actual about 25%",
      "Related: the illusion of transparency",
    ],
    ['invisible-gorilla'],
  ),
  'invisible-gorilla': dd(
    "Daniel Simons and Christopher Chabris built on a 1970s experiment by Ulric Neisser. Viewers counted passes of a basketball between players in white shirts while players in black shirts also moved around, and about half failed to see a person in a gorilla suit thump their chest in the middle. The video is easy to find and the effect works best when you do not know about it.",
    "It is not just a trick for students: in a 2013 study, most of a group of expert radiologists missed a gorilla image inserted into lung scans, even though eye-tracking showed many looked right at it. The authors received an Ig Nobel Prize in 2004.",
    [
      "Simons and Chabris, 1999",
      "About 50% missed the gorilla",
      "2013: 20 of 24 radiologists missed a gorilla in a scan",
    ],
    ['smashed-cars'],
  ),
  'smashed-cars': dd(
    "Elizabeth Loftus and John Palmer showed students films of traffic accidents and asked how fast the cars were going when they 'smashed into' each other, or 'hit' or 'contacted'. The 'smashed' group estimated higher speeds, around 41 mph versus about 32 mph for 'contacted'. A week later the 'smashed' group was more likely to say they had seen broken glass, though there was none.",
    "Loftus later showed that false memories can be planted: in a 1995 study about a quarter of participants came to believe they had been lost in a shopping mall as a child. This matters for law, where eyewitness mistakes are a major cause of wrongful convictions.",
    [
      "Loftus and Palmer, 1974",
      "'Smashed' about 41 mph versus 'contacted' about 32 mph",
      "'Lost in the mall' study, 1995",
    ],
    ['invisible-gorilla'],
  ),
  'ikea-effect': dd(
    "In one experiment, participants who assembled IKEA boxes were willing to pay about 63% more for them than other people paid for the same boxes already assembled. The same happened with origami and with Lego sets. The study appeared in 2012 and gave the effect its name.",
    "The effect disappeared when people failed to finish the item or had their creation taken apart. The attachment comes from completing the project, not just from working on it.",
    [
      "Norton, Mochon and Ariely, 2012",
      "Self-assembled boxes valued around 63% higher",
      "No effect when the task was left unfinished",
    ],
  ),
  'zeigarnik': dd(
    "Bluma Zeigarnik studied under Kurt Lewin in Berlin, and her 1927 experiments had people do small tasks, some of which were interrupted. The story of the waiter in a Berlin restaurant who remembered unpaid orders is the legend behind the idea. Many later attempts to find the memory advantage for unfinished tasks did not show a reliable effect.",
    "A related finding is that people feel an urge to go back to interrupted tasks, called the Ovsiankina effect. Masicampo and Baumeister showed in 2011 that making a plan for how to finish a goal can reduce the nagging thoughts about it, even before the task is done.",
    [
      "Zeigarnik, 1927, under Kurt Lewin",
      "Memory advantage: inconsistent in replications",
      "Making a specific plan reduces intrusive thoughts (2011)",
    ],
    ['marshmallow'],
  ),
  'power-pose': dd(
    "The 2010 study had just 42 participants, and the claim of hormone changes was widely advertised after a very popular TED talk. In 2015, Ranehill and colleagues ran a larger study of about 200 people and found no change in hormones or risk-taking, only that people felt more powerful. In 2016, first author Dana Carney posted a statement saying she did not believe the effects were real.",
    "The episode became a symbol of the replication crisis: a large 2015 project that tried to repeat 100 psychology studies reproduced only about a third to two-fifths of the results. The self-reported feeling of confidence is the only part that still has some support.",
    [
      "Original study: 2010, 42 participants",
      "Ranehill et al., 2015: no hormone effect",
      "Carney publicly withdrew support in 2016",
    ],
    ['dunning-kruger'],
  ),
  'own-voice': dd(
    "When you speak, vibrations travel from your vocal cords through your skull and jaw to your inner ear as well as through the air. Bone carries low frequencies better, so your own voice sounds deeper and richer to you. Recordings only capture the air-conducted version, plus the limits of the microphone and speakers.",
    "Part of the discomfort is simply unfamiliarity, and researchers sometimes call it voice confrontation. Most people get used to the recorded sound with practice.",
    [
      "Two routes: air and bone conduction",
      "Bone conduction boosts low frequencies",
      "Others hear only the air-conducted voice",
    ],
  ),
  'genovese': dd(
    "Kitty Genovese was killed in Queens, New York, on 13 March 1964, and a New York Times story two weeks later reported that 38 neighbours watched and did nothing. Later research found that the details were exaggerated: few people saw the attack, some did not understand what was happening, and a friend, Sophie Farrar, reached her before she died. Her killer, Winston Moseley, was caught and convicted.",
    "The bystander effect is real in lab studies: in a 1968 experiment by Darley and Latané, most people who thought they were alone reported a seizure, but far fewer did when they believed four others were also listening. A 2011 meta-analysis found, however, that it is weaker in clearly dangerous emergencies.",
    [
      "Attack date: 13 March 1964, Queens",
      "Darley and Latané lab study: 1968",
      "Fischer et al. meta-analysis: 2011",
    ],
    ['smashed-cars'],
  ),
  'marshmallow': dd(
    "Walter Mischel's marshmallow experiments at Stanford's Bing nursery school used fewer than 100 children, mostly from a university community. The 2018 study by Watts, Duncan and Quan used a larger and more varied group of about 900 children. They found a link between waiting and later results that was about half the size, and it shrank further when family background and early cognitive skills were considered.",
    "A 2013 experiment found that children who had been shown that an adult was unreliable waited far less, about 3 minutes against about 12 minutes. That suggests that giving up early can be a sensible reaction to an environment where promises are not kept.",
    [
      "Original study: 1960s and 70s at Stanford",
      "Replication: Watts, Duncan and Quan, 2018",
      "Kidd et al. 2013: about 3 versus 12 minutes of waiting",
    ],
    ['power-pose'],
  ),

  // ───────────────────────────── HISTORY ─────────────────────────────
  'oxford-aztec': dd(
    "There is no exact founding date for Oxford. Teaching is recorded from 1096, and the numbers of scholars grew sharply after 1167, when King Henry II ordered English students home from the University of Paris. Tenochtitlan, the Aztec capital, was founded on an island in Lake Texcoco in 1325.",
    "Oxford was also older than the Aztec empire itself, which formed in 1428 with an alliance of three cities, and it was already about 400 years old when Tenochtitlan fell to Spain in 1521. The University of Bologna, founded around 1088, is usually named as the oldest in Europe.",
    [
      "Teaching at Oxford recorded from 1096",
      "Tenochtitlan founded 1325",
      "Tenochtitlan fell in 1521",
    ],
    ['cleopatra-timeline'],
  ),
  'emu-war': dd(
    "After the First World War, many veterans were given farmland in Western Australia and then struggled when wheat prices collapsed. Thousands of emus arrived in the Campion district looking for water and ruined crops and fences. The government sent a small group under Major G. P. W. Meredith with two Lewis guns and roughly 10,000 rounds.",
    "Meredith's own reports claimed roughly 1,000 emus killed, but the birds scattered into small groups and the soldiers found them hard to hit. A bounty system later paid farmers for emu kills and was judged more effective, and emus are not endangered today.",
    [
      "Operation began 2 November 1932",
      "Two Lewis guns, about 10,000 rounds",
      "Bounty scheme used afterwards",
    ],
    ['shortest-war'],
  ),
  'guillotine-starwars': dd(
    "The guillotine was introduced during the French Revolution and first used on 25 April 1792. It stayed the legal method of execution in France for almost two centuries. Hamida Djandoubi was executed in Marseille on 10 September 1977.",
    "France ended the death penalty in 1981, after a campaign by Justice Minister Robert Badinter under President Mitterrand. Star Wars premiered on 25 May 1977, so the film was in cinemas months before the last execution.",
    [
      "First use of the guillotine: April 1792",
      "Last use: 10 September 1977",
      "Death penalty abolished in France: 1981",
    ],
  ),
  'shortest-war': dd(
    "The conflict began after the pro-British Sultan of Zanzibar died on 25 August 1896 and his cousin Khalid bin Barghash took the palace without permission. The British demanded he leave and gave an ultimatum, which expired on 27 August at 9 a.m. The bombardment began right then and ended within about 40 minutes.",
    "Casualties were very uneven: an estimated 500 people on the Zanzibar side were killed or wounded, against one injured British sailor. The sultan's own yacht, which was named Glasgow, was sunk, and Khalid escaped to the German consulate.",
    [
      "Date: 27 August 1896",
      "Duration: roughly 38 to 45 minutes",
      "Royal Navy ships fired on the palace",
    ],
    ['emu-war'],
  ),
  'dancing-plague': dd(
    "The main evidence is in city records, chronicles and doctors' notes from Strasbourg, then part of the Holy Roman Empire. A woman named Frau Troffea began dancing in July 1518, and the outbreak grew over the following weeks. Authorities first encouraged dancing, even building a stage, before banning music and sending dancers to a shrine of St. Vitus at Saverne.",
    "How many died is not known; the often-quoted rate of about 15 deaths a day comes from much weaker evidence. Similar outbreaks were reported along the Rhine in the 1300s, and historians think extreme stress during famine and disease, plus strong belief in saints' curses, drove a form of mass psychogenic illness.",
    [
      "Began in July 1518",
      "Authorities sent dancers to a shrine of St. Vitus",
      "Earlier dance outbreaks reported in 1374",
    ],
    ['salem'],
  ),
  'tulip-mania': dd(
    "The most famous account of the tulip crash comes from Charles Mackay's 1841 book, written two centuries later. Historian Anne Goldgar checked actual Dutch records and found few people ruined; the sharp price spike was mostly among a small group of traders in a few months of 1636 and 1637. Many deals were futures contracts that were simply never completed.",
    "Prized streaked tulips got their patterns from a virus spread by aphids, which also weakened the bulbs. When prices collapsed in early 1637, the Dutch economy simply kept growing through its Golden Age.",
    [
      "Peak in early 1637",
      "Goldgar's book: Tulipmania (2007)",
      "Streaked patterns were caused by a virus",
    ],
  ),
  'viking-helmets': dd(
    "Only one almost complete Viking-age helmet survives: the Gjermundbu helmet, found in Norway in 1943, from around 970 CE. It is a rounded iron cap with a guard around the eyes, and no horns. Horns would also have made helmets worse at deflecting blows.",
    "Horned helmets do exist in Europe, but from the Bronze Age, such as the Veksø helmets from Denmark, which are well over 1,500 years older than the Viking Age and probably ceremonial. The look in popular culture was shaped by costume designer Carl Emil Doepler for Wagner's Ring Cycle, first performed in full in 1876.",
    [
      "Gjermundbu helmet: found in 1943, c. 970 CE",
      "Veksø horned helmets: around 900 BCE",
      "Wagner's Ring Cycle: Bayreuth, 1876",
    ],
    ['napoleon-height'],
  ),
  'napoleon-height': dd(
    "Napoleon died in 1821, and his doctors measured him at 5 pieds 2 pouces in French units. The old French inch was longer than the English one, which makes that about 1.69 m, a little above the average height for French men at the time. British cartoonists like James Gillray drew him as tiny to mock him.",
    "He was often surrounded by his Imperial Guard, who were chosen to be tall, which made him look smaller beside them. The nickname 'le petit caporal' was a friendly one from his soldiers, not a comment on his height.",
    [
      "Recorded height: 5 pieds 2 pouces, about 1.69 m",
      "French inch was longer than the English inch",
      "Died in 1821 on Saint Helena",
    ],
    ['viking-helmets'],
  ),
  'mincemeat': dd(
    "The plan, devised by Ewen Montagu and Charles Cholmondeley, used a body found floating off Huelva, Spain, in April 1943 chained to a briefcase of faked letters. The identity was an invented Royal Marines officer called Major William Martin. The letters suggested the Allied attack would hit Greece and Sardinia instead of Sicily.",
    "The dead man was identified only in 1996: he was Glyndwr Michael, a Welsh man who had died from swallowing rat poison, and the British had used his body without his family's knowledge. The real invasion of Sicily began on 10 July 1943, and German forces had been shifted away in part.",
    [
      "Body found off Huelva in April 1943",
      "Real identity revealed in 1996: Glyndwr Michael",
      "Invasion of Sicily: 10 July 1943",
    ],
    ['acoustic-kitty'],
  ),

  // ───────────────────────────── ANCIENT ─────────────────────────────
  'cleopatra-timeline': dd(
    "The Great Pyramid was built for Pharaoh Khufu around 2560 BCE, and Cleopatra VII ruled Egypt from 51 BCE until 30 BCE. Cleopatra was from the Ptolemaic dynasty, founded by a Macedonian Greek general under Alexander the Great, and ancient writers said she was the first of her family to bother learning Egyptian. Egypt had already been a civilization for over two thousand years by her time.",
    "A similar surprise from deep time is that Tyrannosaurus rex lived closer to us than to Stegosaurus. Cleopatra's death in 30 BCE ended the last pharaonic dynasty and Egypt became a Roman province.",
    [
      "Great Pyramid built around 2560 BCE",
      "Cleopatra VII lived 69 to 30 BCE",
      "Apollo 11 landed on the Moon in 1969",
    ],
    ['pyramid-builders', 'oxford-aztec'],
  ),
  'roman-concrete': dd(
    "Roman builders mixed volcanic ash from near Pozzuoli with lime and rubble, and the result has survived in the Pantheon, whose unreinforced concrete dome is about 43 metres wide and was finished around 126 CE. The 2023 study led by Admir Masic proposed that the white lumps were not mixing mistakes but evidence of 'hot mixing' with quicklime. Water entering a crack dissolves calcium from the lumps and then recrystallises it.",
    "Earlier research by Marie Jackson found that harbour concrete grew rare crystal minerals like aluminous tobermorite when seawater seeped in over centuries, making it stronger. Cement production today is a major source of carbon dioxide, often put at around 8% of global emissions, which is why researchers study Roman methods.",
    [
      "Pantheon dome: about 43 m wide, c. 126 CE",
      "Study by Seymour et al., Science Advances, 2023",
      "Volcanic ash from the Bay of Naples was key",
    ],
    ['antikythera'],
  ),
  'antikythera': dd(
    "Sponge divers found the wreck in 1900, and the lump of corroded bronze was noticed by archaeologist Valerios Stais in 1902. In the 1950s and 1970s Derek de Solla Price studied it with X-rays, and modern 3D X-ray scans by an international team in the 2000s revealed inscriptions and dozens of gears. About 30 gears survive.",
    "It tracked the Moon's phases and the 19-year Metonic calendar, predicted eclipses using the 223-month Saros cycle, and even showed the dates of the Olympic Games. A 2021 reconstruction by a UCL team proposed a working front display for the planets, though some details are still guesses.",
    [
      "Wreck found 1900, mechanism noticed 1902",
      "About 30 surviving bronze gears",
      "Saros cycle: 223 months for eclipse prediction",
    ],
    ['roman-concrete'],
  ),
  'gobekli-tepe': dd(
    "German archaeologist Klaus Schmidt began excavating the site in 1994 after noticing worked stones on a hilltop in southeastern Turkey. The pillars, up to about 5 metres tall, were carved from limestone with stone tools and arranged in circles. The site was deliberately buried under soil and rubble by around 8000 BCE, which preserved it.",
    "Nearby hills are where wild einkorn wheat was domesticated, according to DNA studies, so the builders lived at the very beginning of farming. Whether the site was a temple, a gathering place or something else is still unknown, as no one has found writing from that time.",
    [
      "Dated to about 9500 BCE",
      "Excavations began in 1994 under Klaus Schmidt",
      "UNESCO World Heritage Site since 2018",
    ],
    ['pyramid-builders'],
  ),
  'pyramid-builders': dd(
    "Archaeologists Mark Lehner and Zahi Hawass uncovered a workers' town and cemeteries south of the Giza pyramids. Skeletons show healed fractures and even amputations, which means that injured workers were treated. Bakeries and breweries, and the remains of large amounts of cattle, sheep and goat bones, show that workers were fed well.",
    "In 2013 archaeologists found the oldest known inscribed papyri at Wadi al-Jarf, including a logbook by an official named Merer describing how his team shipped limestone for Khufu's pyramid. The old slave story comes mainly from the Greek writer Herodotus, who wrote about two thousand years after the pyramid was built.",
    [
      "Workers' town found at Giza in the 1990s",
      "Crew graffiti such as 'Friends of Khufu'",
      "Merer's logbook found in 2013",
    ],
    ['cleopatra-timeline'],
  ),
  'quipu': dd(
    "The Inca had no known writing system, but record keepers called quipucamayocs used khipus of cotton or camelid fibre to track people, goods and taxes. In the 1920s Leland Locke showed that the knots encode numbers in a base-10 system. Roughly a thousand khipus survive, and the Harvard Khipu Database collects data on hundreds of them.",
    "Some khipus do not follow numerical rules, so researchers such as Sabine Hyland have argued that certain ones may record names or even words, perhaps by colour and ply direction. The question is not settled, and no one has yet proven that khipus could write full sentences.",
    [
      "Base-10 number system confirmed by Locke in 1923",
      "About 1,000 known khipus",
      "Spanish courts once accepted khipus as records",
    ],
    ['indus-sanitation'],
  ),
  'indus-sanitation': dd(
    "The cities were discovered in the 1920s: Harappa was first excavated in 1921 and Mohenjo-daro in 1922. They used standardised mud bricks in a regular ratio, and homes had covered brick drains connected to street sewers. The civilization also had a port at Lothal and traded with Mesopotamia.",
    "The script has around 400 signs, but inscriptions are very short, with most having only a handful of signs, which makes decipherment extremely hard. Its decline around 1900 BCE is blamed on changing rivers and a weakening monsoon, though this is still debated.",
    [
      "Harappa excavated from 1921, Mohenjo-daro from 1922",
      "Peak: about 2600 to 1900 BCE",
      "Roughly 400 different script signs",
    ],
    ['quipu'],
  ),
  'terracotta-army': dd(
    "The pits near the tomb of Qin Shi Huang, who unified China in 221 BCE, hold more than 8,000 soldiers as well as horses and chariots. Craftsmen built bodies from standard parts and then individualised faces, hairstyles and details. The ancient historian Sima Qian wrote that the emperor's tomb has rivers of mercury, and modern soil tests found unusually high mercury levels over the burial mound.",
    "The tomb itself has never been opened, partly because archaeologists worry about preservation. When the soldiers were excavated, their lacquer undercoat started curling within minutes in dry air, taking the paint with it.",
    [
      "Discovered in March 1974 near Xi'an",
      "Qin Shi Huang died in 210 BCE",
      "Main tomb mound remains unopened",
    ],
    ['pyramid-builders'],
  ),
  'library-alexandria': dd(
    "The Library was part of the Mouseion in Alexandria, founded under the early Ptolemies in the 3rd century BCE. Scholars like Eratosthenes, who estimated Earth's circumference, and Callimachus, who compiled a huge catalogue, worked there. Julius Caesar's fire in 48 BCE burned ships and warehouses, and evidence is thin on how many books were lost.",
    "The famous tale of a caliph's army burning the library in 642 CE comes from writers centuries later and is doubted by most historians, while further damage came from war in the 270s and the destruction of the Serapeum in 391 CE. A new library, the Bibliotheca Alexandrina, opened in 2002.",
    [
      "Founded in the 3rd century BCE",
      "Caesar's fire: 48 BCE",
      "Serapeum destroyed: 391 CE",
    ],
    ['antikythera'],
  ),
  'maya-zero': dd(
    "Maya scribes used a number system built on 20s, with dots for ones, bars for fives and a shell shape for zero. Their Long Count calendar needed a zero to mark 'none of this unit', and it counted days from a starting date equal to 11 August 3114 BCE in the most common correlation. The Maya also tracked Venus's 584-day cycle with great accuracy in the Dresden Codex.",
    "Zero as a placeholder was also used by the Babylonians, but India was the first place to treat zero as a real number with rules, in the work of Brahmagupta in 628 CE. The end of a Maya cycle in December 2012 led to 'end of the world' stories that no Maya text actually predicted.",
    [
      "Base-20 number system with a shell glyph for zero",
      "Long Count epoch: 11 August 3114 BCE",
      "Brahmagupta's rules for zero: 628 CE",
    ],
    ['quipu'],
  ),

  // ───────────────────────────── GEOGRAPHY ─────────────────────────────
  'baikal': dd(
    "Baikal lies in a rift valley where the Earth's crust is slowly pulling apart, which is why it is so deep and so old. More than 300 rivers and streams feed it, but only one, the Angara, flows out. Its volume is about 23,600 cubic kilometres, slightly more than the five Great Lakes together.",
    "About 80% of its animal species live nowhere else, including the Baikal seal, one of very few seals that live in fresh water. In winter the surface freezes thick enough to drive vehicles on.",
    [
      "Maximum depth about 1,642 m",
      "Age roughly 25 million years",
      "Only outflow: the Angara River",
    ],
    ['dead-sea'],
  ),
  'point-nemo': dd(
    "The spot, at about 48°52′S 123°23′W, was calculated in 1992 by engineer Hrvoje Lukatela as the ocean point farthest from any land. The nearest land is shared by three places: Ducie Island in the Pitcairn group, Motu Nui near Easter Island, and Maher Island off Antarctica, each about 2,700 km away. It is named after Captain Nemo from Jules Verne's novels.",
    "Since the 1970s, space agencies have steered more than 250 retired satellites and spacecraft to crash there, including the Russian Mir station in 2001. The International Space Station is also expected to end up there at the end of its life, around 2030.",
    [
      "Calculated by Hrvoje Lukatela in 1992",
      "About 2,688 km from the nearest land",
      "Mir space station sank there in 2001",
    ],
    ['challenger-deep'],
  ),
  'russia-timezones': dd(
    "Russia spans from UTC+2 in Kaliningrad to UTC+12 in Kamchatka, which makes 11 zones. In 2011 it adopted permanent summer time and then switched to permanent standard time in 2014 after complaints about dark winter mornings. The Trans-Siberian Railway from Moscow to Vladivostok is about 9,289 km and crosses seven time zones.",
    "Russia is the largest country by area, but France has more time zones in total when its overseas territories are counted, 12 or 13 depending on whether Antarctica is included.",
    [
      "UTC+2 (Kaliningrad) to UTC+12 (Kamchatka)",
      "Trans-Siberian Railway: about 9,289 km",
      "France has more zones when overseas territories count",
    ],
    ['diomede'],
  ),
  'dead-sea': dd(
    "The Dead Sea sits in the Jordan Rift Valley, and its water has nowhere to go but to evaporate, so salts concentrate. Much of the Jordan River's water is now taken for farms and cities upstream, so very little reaches it. The level has been dropping by roughly a metre a year in recent decades.",
    "As the water retreats, fresh groundwater dissolves underground salt layers and the ground above collapses, creating thousands of sinkholes along the shore. The water is about 34% salt, around ten times the ocean's, making it dense enough that people float easily.",
    [
      "Shore about 430 m below sea level",
      "Salinity around 34%, versus about 3.5% in oceans",
      "Thousands of sinkholes have opened along the shore",
    ],
    ['baikal'],
  ),
  'danakil': dd(
    "The Danakil Depression lies in Ethiopia's Afar region at the junction of three tectonic plates: Arabian, Nubian and Somali. Dallol, at about 125 m below sea level, has some of the highest year-round average temperatures measured anywhere, around 34 °C. The nearby Erta Ale volcano has hosted a lava lake for more than a century.",
    "A 2019 study of the hot, acidic, very salty pools at Dallol found no signs of life, which makes it a useful test site for the limits of life and for the search for it on other planets. The Afar region is also where the 3.2-million-year-old fossil Lucy was found, in 1974.",
    [
      "About 125 m below sea level at Dallol",
      "Average temperature roughly 34 °C",
      "Lucy found in Afar in 1974",
    ],
    ['hydrothermal-vents'],
  ),
  'chimborazo': dd(
    "Earth is not a perfect sphere. Its rotation makes it bulge at the equator, so the equatorial radius is about 21 km longer than the polar radius. Chimborazo sits at about 1 degree south of the equator, and its summit, 6,263 m above sea level, is roughly 2 km farther from the planet's centre than Everest's.",
    "Alexander von Humboldt tried to climb Chimborazo in 1802 and reached about 5,880 m, a record altitude for the time. His observations of how plant life changes with height helped create ideas in ecology.",
    [
      "Chimborazo: 6,263 m above sea level",
      "Everest: about 8,849 m above sea level",
      "Mauna Kea: about 10,200 m from seafloor base",
    ],
    ['olympus-mons'],
  ),
  'diomede': dd(
    "The International Date Line weaves around the Diomede Islands in the Bering Strait. Little Diomede belongs to Alaska and has fewer than 100 residents, while Big Diomede is Russian and has no permanent civilian population, only a military and weather station. During the Cold War the border between them was nicknamed the Ice Curtain.",
    "In 1987 American long-distance swimmer Lynne Cox swam between the islands in water just a few degrees above freezing, taking about two hours. The clock-time gap between the two islands is around 20 hours, varying a little with daylight saving time.",
    [
      "About 3.8 km between the islands",
      "Lynne Cox swam the strait in 1987",
      "Little Diomede has fewer than 100 residents",
    ],
    ['russia-timezones'],
  ),
  'green-sahara': dd(
    "The cycle is driven by a slow wobble of Earth's axis that repeats about every 23,000 years and changes how much sunlight the Northern Hemisphere gets in summer. At the peak, the African monsoon pushed far north and filled basins with lakes, including a huge Lake Mega-Chad. Rock art such as the Cave of Swimmers in Egypt's Gilf Kebir, found in 1933, shows people who lived there.",
    "The dry bed of the old Mega-Chad lake, the Bodélé Depression, is now the world's biggest dust source. Tens of millions of tonnes of Saharan dust blow across the Atlantic each year, and some of it fertilises the Amazon rainforest.",
    [
      "African Humid Period: about 11,000 to 5,000 years ago",
      "Orbital cycle of about 23,000 years drives it",
      "Cave of Swimmers found in 1933",
    ],
    ['antarctica-desert'],
  ),
  'uyuni': dd(
    "Salar de Uyuni is the dried-up remains of ancient lakes on Bolivia's high plateau, at an altitude of about 3,650 m. Its elevation varies by less than a metre over huge distances, which makes it so flat that satellite operators use it to calibrate their instruments. The salt crust is several metres thick in places, and under it lies brine rich in lithium.",
    "The mirror effect only appears in the rainy season, from about January to March, when water a few centimetres deep covers the flats. Bolivia is estimated to hold some of the largest lithium resources in the world, but extracting them has been slow and controversial.",
    [
      "Area about 10,000 km²",
      "Altitude about 3,650 m",
      "Used to calibrate satellite altimeters",
    ],
    ['danakil'],
  ),
  'antarctica-desert': dd(
    "By the standard definition, a desert receives less than 250 mm of precipitation a year, and most of Antarctica gets far less than that. The continent is covered by an ice sheet up to about 4.8 km thick, which holds roughly 60 to 70% of Earth's fresh water. That ice built up over millions of years from small amounts of snow that never melted.",
    "The McMurdo Dry Valleys are almost snow-free and are among the driest places on Earth. Antarctica also holds the lowest temperature ever recorded at ground level, minus 89.2 °C at Vostok Station in July 1983.",
    [
      "Desert threshold: under 250 mm of precipitation a year",
      "Ice sheet up to about 4.8 km thick",
      "Record low: minus 89.2 °C at Vostok, 1983",
    ],
    ['green-sahara'],
  ),

  // ───────────────────────────── TECHNOLOGY ─────────────────────────────
  'first-bug': dd(
    "The moth was found on 9 September 1947 by operators of the Harvard Mark II computer, a team associated with Grace Hopper, and taped into the logbook. The page is now in the Smithsonian's collection. The joke in the log was that they were 'debugging' the computer, a word that engineers already used for glitches.",
    "Thomas Edison wrote about 'bugs' in his inventions in an 1878 letter. Grace Hopper also liked to hand out pieces of wire about 30 cm long to show how far light travels in one nanosecond.",
    [
      "Moth found 9 September 1947",
      "Edison used 'bugs' in an 1878 letter",
      "Light travels about 30 cm in a nanosecond",
    ],
    ['apollo-computer'],
  ),
  'apollo-computer': dd(
    "The Apollo Guidance Computer was designed at MIT's Instrumentation Laboratory and used integrated circuits at a time when they were new. Its software defined the rules for navigation, and Margaret Hamilton led the team that wrote the flight software. The program memory was woven at Raytheon, and the women who made it were sometimes nicknamed 'Little Old Ladies'.",
    "During the Apollo 11 landing, the computer reported 1202 and 1201 alarms because it was overloaded with extra radar data. It was designed to drop low-priority tasks, and mission control, advised by young engineer Jack Garman and Steve Bales, decided to continue.",
    [
      "About 2 KB of erasable memory, ~72 KB of rope memory",
      "Clock speed around 2 MHz",
      "1202 alarm during the Apollo 11 landing",
    ],
    ['ibm-ramac'],
  ),
  'first-website': dd(
    "Tim Berners-Lee wrote his first proposal at CERN in March 1989, and the first page went live on a NeXT computer in 1990 to 1991, with a public announcement on 6 August 1991. A note on the machine said it was a server and must not be switched off. In April 1993, CERN released the web software into the public domain, so anyone could use it freely.",
    "The Web and the Internet are different things. The Internet, which was running by 1 January 1983 when it adopted its main protocol, is the network of networks, and the Web is a system of linked pages running on top of it.",
    [
      "Proposal: March 1989, CERN",
      "Announced 6 August 1991",
      "Web software released free in April 1993",
    ],
    ['email-older'],
  ),
  'qwerty': dd(
    "Christopher Latham Sholes patented his typewriter design in 1868, and the Remington company began producing a version in 1873. Koichi and Motoko Yasuoka argued that the layout was changed after Sholes talked to telegraph operators who were transcribing Morse code, and that the order of letters reflected their needs. The research is based on historical records rather than a single proof document.",
    "The top row contains all the letters in the word TYPEWRITER, which is often told as a sales trick. The Dvorak layout from 1936 is often described as faster, but careful studies have not shown a large advantage.",
    [
      "Sholes patent: 1868",
      "Remington production: 1873",
      "Dvorak layout: patented 1936",
    ],
  ),
  'ibm-ramac': dd(
    "IBM announced the 350 disk storage unit on 4 September 1956 as part of the RAMAC 305 computer, short for Random Access Method of Accounting and Control. The fifty platters spun at 1,200 rpm, and a single access arm moved up and down to reach any disk in under a second. It was a breakthrough because earlier systems used tape, which had to be read in order.",
    "A modern terabyte microSD card is smaller than a fingernail and holds hundreds of thousands of times more than the RAMAC did. The first hard drive was leased rather than sold, at about $3,200 a month.",
    [
      "Announced 4 September 1956",
      "Fifty 24-inch platters spinning at 1,200 rpm",
      "Rented for roughly $3,200 per month",
    ],
    ['apollo-computer'],
  ),
  'email-older': dd(
    "Ray Tomlinson worked at the company BBN in Cambridge, Massachusetts, and sent a message between two computers sitting side by side on the ARPANET in 1971. Electronic mail on a single computer already existed, such as the MAILBOX command at MIT in 1965. Tomlinson picked the @ symbol because it was unused in names and meant 'at'.",
    "The first message ever sent over ARPANET, on 29 October 1969, was meant to be LOGIN but the system crashed after the letters 'LO'. The first mass unwanted email, now called spam, was sent in 1978 to roughly 400 people.",
    [
      "First network email: 1971, Ray Tomlinson",
      "First ARPANET message 'LO': 29 October 1969",
      "First spam: 1978",
    ],
    ['first-website'],
  ),
  'gps-relativity': dd(
    "GPS satellites orbit at about 20,200 km, moving at around 3.9 km/s, and each carries atomic clocks. Special relativity slows a moving clock, while general relativity speeds up a clock in weaker gravity. Together they make satellite clocks gain about 38 microseconds a day compared with clocks on the ground, and because light travels about 300 metres in a microsecond, the error would grow by roughly 11 km a day.",
    "Engineers set the clocks to run slightly slow before launch, at a frequency of about 10.22999999543 MHz instead of 10.23 MHz. A receiver needs signals from at least four satellites to work out position and time.",
    [
      "Gravity effect: about +45 microseconds per day",
      "Speed effect: about -7 microseconds per day",
      "Net drift of about 38 microseconds, around 11 km of error daily",
    ],
    ['voyager-light-day'],
  ),
  'first-sms': dd(
    "Neil Papworth, working for the contractor Sema Group, typed 'Merry Christmas' on a computer on 3 December 1992 and sent it to Richard Jarvis's Orbitel 901 phone on Vodafone's network. The phone could not reply because handsets had no way to send text yet. The 160-character limit was chosen in 1985 by Friedhelm Hillebrand, who counted letters on postcards and telex messages and found most were shorter than that.",
    "Emoji came later: Shigetaka Kurita designed the first set of 176 pictures of 12 by 12 pixels for a Japanese mobile service in 1999. Mobile text messaging only became hugely popular in the late 1990s.",
    [
      "First SMS sent 3 December 1992",
      "160-character limit set by Friedhelm Hillebrand, 1985",
      "First emoji set: 176 icons in 1999",
    ],
    ['email-older'],
  ),
  'alphago-37': dd(
    "DeepMind's AlphaGo played Lee Sedol in Seoul in March 2016 and won four of the five games. Go has about 2 times 10 to the power of 170 legal positions, far too many for brute-force search, so AlphaGo combined neural networks that learned from human games with self-play. Move 37 in game 2 was a shoulder hit on the fifth line, which looked strange to commentators.",
    "Lee Sedol won game 4 with a surprising move 78, now called the 'hand of God' move, which was the only game he won in the match. In 2017 AlphaGo Zero learned entirely from self-play and then beat the earlier version 100 games to 0.",
    [
      "Match in Seoul, March 2016, AlphaGo won 4-1",
      "Move 37 estimated at about 1 in 10,000 for humans",
      "AlphaGo Zero beat AlphaGo 100-0 (2017)",
    ],
    ['chess-atoms'],
  ),
  'undersea-cables': dd(
    "Light pulses travel through glass fibres that are wrapped in layers of protective material, with much thicker armour near coasts where anchors and fishing gear pose a danger. The total length of cable on the seabed is well over a million kilometres. Specialised ships lay them and also grab and repair them after breaks.",
    "The first transatlantic telegraph cable in 1858 worked for only a few weeks, but one laid in 1866 lasted. In January 2022 an undersea volcanic eruption near Tonga cut that nation's only international cable and left it largely disconnected for weeks.",
    [
      "About 99% of intercontinental data goes by cable",
      "First transatlantic telegraph cable: 1858",
      "Tonga cut off after the January 2022 eruption",
    ],
    ['seafloor-map'],
  ),

  // ───────────────────────────── OCEAN ─────────────────────────────
  'seafloor-map': dd(
    "Ships map the seafloor with multibeam sonar, which sends out a fan of sound pulses and times the echoes, but a ship can only survey a narrow strip at a time. Satellites can detect tiny bumps in the sea surface caused by gravity over underwater mountains, which gives a rough map with a resolution of several kilometres. Seabed 2030, a project of the Nippon Foundation and GEBCO launched in 2017, collects data from many sources to fill the gaps.",
    "The first deep soundings were done by the HMS Challenger expedition in 1872 to 1876 using weighted ropes. Even today, the sea covers about 71% of Earth, and the large unmapped regions are mostly the deepest and most remote places.",
    [
      "Seabed 2030 launched in 2017",
      "About a quarter mapped at high resolution by 2024",
      "Challenger expedition: 1872 to 1876",
    ],
    ['challenger-deep'],
  ),
  'challenger-deep': dd(
    "Challenger Deep lies at the southern end of the Mariana Trench in the western Pacific. The first people to reach the bottom were Jacques Piccard and US Navy Lieutenant Don Walsh on 23 January 1960 in the bathyscaphe Trieste. Measurements of the depth vary slightly with the method, and values between about 10,900 and 10,935 m are quoted.",
    "In 2020, Kathryn Sullivan became the first woman to reach the bottom, and she was also the first American woman to walk in space. A plastic bag was recorded in the Mariana Trench in a database of deep-sea debris at nearly 10,900 m.",
    [
      "First descent: Walsh and Piccard, 23 January 1960",
      "Cameron solo dive: March 2012",
      "Everest would be covered by roughly 2 km of water",
    ],
    ['point-nemo'],
  ),
  'anglerfish': dd(
    "Deep-sea anglerfish live below about 1,000 m, where there is no sunlight. The bacteria in the lure were discovered to be a specialised partnership, and they have lost genes needed to live independently, so they cannot be grown in a lab. Only females have the lure.",
    "A 2020 study found that some anglerfish have lost key genes of the adaptive immune system, which probably allows males to fuse to females without being rejected. The fused male shares the female's blood supply and provides sperm in return.",
    [
      "Lure: a modified fin spine called the esca",
      "Males of some species fuse to the female",
      "2020 study: loss of immune genes in some species",
    ],
    ['giant-squid-filmed'],
  ),
  'giant-squid-filmed': dd(
    "Giant squid carcasses had washed ashore for centuries, which probably inspired the kraken legends. Tsunemi Kubodera took the first photographs of a living one in 2004 off the Ogasawara Islands. In 2012 the team used a camera with red light that deep-sea animals cannot easily see, and an electronic jellyfish lure to attract it.",
    "Giant squid can reach about 13 metres in length and have the largest eyes in the animal kingdom, about the size of a dinner plate. In 2019 Edith Widder's team filmed another in the Gulf of Mexico, the first in US waters.",
    [
      "First live photos: 2004; first video in habitat: 2012",
      "Filmed at about 630 m depth",
      "Eyes up to roughly 27 cm across",
    ],
    ['anglerfish'],
  ),
  'whale-fall': dd(
    "The first whale fall was discovered in 1987 by the submersible Alvin off California, when scientists found a whale skeleton surrounded by animals. Researcher Craig Smith described three stages: scavengers, then animals feeding on the leftover organic matter, and finally a long stage in which bacteria break down the bones and make sulphur-based chemicals. Osedax worms were first found by MBARI researchers in 2002.",
    "Only female Osedax have roots that grow into the bones, and the tiny males live inside their tubes. A large carcass can supply the seafloor with roughly as much carbon as would normally fall there in a couple of thousand years.",
    [
      "First seen by Alvin in 1987",
      "Osedax 'zombie worms' described in 2002",
      "Three stages over decades",
    ],
    ['hydrothermal-vents'],
  ),
  'hydrothermal-vents': dd(
    "The 1977 discovery was made on the Galápagos Rift by scientists in the submersible Alvin, who were looking for hot water vents and instead found whole communities. Giant tube worms, up to about 2 metres long, have no mouth or gut and rely on bacteria inside them. In 1979, 'black smokers' were found on the East Pacific Rise, spewing water heated to over 350 °C.",
    "The water at the vents stays liquid well above 100 °C because of the crushing pressure. Some scientists think similar vents may have hosted the first life on Earth, though that is still a hypothesis.",
    [
      "Discovered in 1977 at the Galápagos Rift",
      "Black smokers found in 1979",
      "Fluids over 350 °C stay liquid under pressure",
    ],
    ['whale-fall'],
  ),
  'dark-oxygen': dd(
    "The study by Andrew Sweetman and colleagues took measurements in the Clarion-Clipperton Zone of the Pacific, where metal-rich nodules cover the seabed. They saw oxygen levels rise in sealed chambers, and they measured small voltages, up to roughly 0.95 volts, on single nodules. Seawater electrolysis is the proposed mechanism.",
    "Critics suggest that the results might be due to measurement problems, and other labs have not yet reproduced them. The result matters because companies want to mine these nodules for metals like nickel, cobalt and manganese, which took millions of years to grow.",
    [
      "Published in Nature Geoscience, 2024",
      "Measured at about 4,000 m depth",
      "Nodules grow only a few millimetres per million years",
    ],
    ['hydrothermal-vents'],
  ),
  'blue-whale-heart': dd(
    "A heart preserved by the Royal Ontario Museum came from a blue whale that died in 2014 off Newfoundland, one of several that were trapped by sea ice and washed up. The preserved heart weighed about 190 kg, about the weight of a large male lion. Blue whales can reach around 30 metres and are the largest animal known to have lived.",
    "In 2019 researchers attached heart-rate tags to blue whales and recorded as few as 2 beats a minute during deep feeding dives and up to about 37 beats a minute right after lunging for food. The huge swings help the heart supply such a giant body.",
    [
      "Heart weight about 190 kg (ROM specimen)",
      "Heart rate: from about 2 to about 37 beats per minute",
      "Length up to about 30 m",
    ],
    ['whale-fall'],
  ),
  'titanic-bacteria': dd(
    "The Titanic sank on 15 April 1912 and was found by Robert Ballard's team on 1 September 1985. It lies in two main pieces about 600 m apart. Halomonas titanicae was described in 2010 from rusticles that were collected from the wreck.",
    "A full-size 3D digital scan of the wreck was completed in 2022, so a record exists even as the metal degrades. Estimates for how fast the ship will disappear vary, and nobody knows exactly when parts will collapse.",
    [
      "Sank 15 April 1912",
      "Discovered 1 September 1985 by Ballard",
      "Depth about 3,800 m",
    ],
    ['whale-fall'],
  ),

  // ───────────────────────────── MYSTERIES ─────────────────────────────
  'wow-signal': dd(
    "Astronomer Jerry Ehman noticed the signal while reviewing printouts from the Big Ear telescope at Ohio State University and circled the code 6EQUJ5 with 'Wow!'. The frequency was close to 1420 MHz, the hydrogen line, a frequency some scientists thought aliens might choose. The 72 seconds is the time the sky patch took to drift across the telescope's beam.",
    "Big Ear had two receivers pointed at the same strip of sky a few minutes apart, and only one picked up the signal, which is a puzzle because a real distant source should have appeared in both. The signal has never been detected again.",
    [
      "Detected 15 August 1977",
      "Frequency near 1420 MHz",
      "Never repeated",
    ],
    ['voyager-light-day'],
  ),
  'voynich': dd(
    "The manuscript is catalogued as Beinecke MS 408 at Yale and is named after Wilfrid Voynich, a book dealer who bought it in 1912. Its roughly 240 pages are full of drawings of plants that do not match known species, star charts and bathing figures. Radiocarbon dating of the vellum was done at the University of Arizona in 2009.",
    "The text follows statistical patterns similar to real languages, which is part of why it is not simply dismissed as random scribbles. The old belief that Roger Bacon wrote it is ruled out, since Bacon died in 1292, well before the parchment was made.",
    [
      "Radiocarbon dated to 1404 to 1438",
      "About 240 pages",
      "Bought by Wilfrid Voynich in 1912",
    ],
    ['quipu'],
  ),
  'dyatlov': dd(
    "The group, led by Igor Dyatlov, was on a ski trek in the northern Urals in February 1959 and camped on the slope of Kholat Syakhl, whose name is often translated as 'Dead Mountain'. The tent was cut open from inside and the hikers left in the cold. Some had serious chest injuries, which any explanation has to account for.",
    "In 2020 Russian prosecutors said the cause was a natural event, an avalanche, and in 2021 snow-mechanics researchers Johan Gaume and Alexander Puzrin published a model of a delayed slab avalanche. Critics say the slope looks too gentle and other factors cannot be ruled out.",
    [
      "Date: night of 1 to 2 February 1959",
      "Ten hikers started, nine died (one turned back sick)",
      "Gaume and Puzrin model: 2021",
    ],
    ['mary-celeste'],
  ),
  'roanoke': dd(
    "The colony was established in 1587 by about 115 settlers under governor John White, who sailed back to England for supplies that year. His return was delayed until 1590 by the war with Spain, including the Armada campaign of 1588. On his return he found the houses taken down and the word CROATOAN carved on a post, and no sign of a struggle.",
    "Croatoan was the name of an island and a Native group, which supports the idea that the colonists moved there. In 2012 researchers found a hidden symbol of a fort under a patch on John White's 1585 map, and archaeologists are still examining sites on Hatteras Island.",
    [
      "Virginia Dare born 18 August 1587",
      "White returned in August 1590",
      "Fort symbol found on a map patch, 2012",
    ],
    ['mary-celeste'],
  ),
  'mary-celeste': dd(
    "The Mary Celeste left New York on 7 November 1872 for Genoa with 1,701 barrels of industrial alcohol and was found on 4 December by the crew of the Dei Gratia. Captain Benjamin Briggs had his wife and young daughter aboard, plus seven crew. Some navigation tools and the lifeboat were gone.",
    "Many of the best-known details, such as hot meals left on the table, were invented in a fictional story by Arthur Conan Doyle in 1884. The real reports describe a ship that was wet below decks but sound.",
    [
      "Left New York: 7 November 1872",
      "Found: 4 December 1872 near the Azores",
      "Cargo: 1,701 barrels of alcohol",
    ],
    ['bermuda-triangle'],
  ),
  'db-cooper': dd(
    "The hijacker boarded Northwest Orient Flight 305 in Portland on 24 November 1971, claimed to have a bomb, got $200,000 in $20 bills and four parachutes, and jumped from the Boeing 727 over southwest Washington. A press mix-up turned the name he used, Dan Cooper, into 'D. B.' Cooper. The FBI investigated thousands of leads and hundreds of suspects.",
    "In 1980 a boy named Brian Ingram found about $5,800 of the cash buried in a riverbank. After the hijacking, airlines installed a 'Cooper vane' on 727s, a device that stops the rear stairs being opened in flight.",
    [
      "Hijacking: 24 November 1971",
      "Ransom: $200,000",
      "Money found in 1980, about $5,800",
    ],
  ),
  'tunguska': dd(
    "The blast happened on 30 June 1908 near the Podkamennaya Tunguska River, but the first scientific expedition, led by Leonid Kulik, reached the area only in 1927. It found trees flattened over about 2,000 square kilometres, pointing outward from the centre, and no crater. Energy estimates are in the range of 10 to 15 megatons of TNT.",
    "The airburst explanation explains the lack of a crater, but not everyone agrees on whether the object was rock or ice. A more recent event, the 2013 Chelyabinsk meteor over Russia, involved an object about 20 metres wide and injured over a thousand people with broken glass.",
    [
      "Date: 30 June 1908",
      "About 2,000 km² of forest flattened",
      "Chelyabinsk 2013: about 20 m object",
    ],
  ),
  'zodiac-cipher': dd(
    "The Zodiac Killer mailed the 340-character cipher to the San Francisco Chronicle on 8 November 1969. It was a homophonic substitution cipher, in which one letter can be represented by several symbols, and the key to solving it was to try transposition patterns of the text as well. The team solved it on 5 December 2020, and the FBI confirmed the solution.",
    "An earlier cipher, with 408 symbols, was solved within about a week in 1969 by Donald and Bettye Harden, a teacher and his wife. Another of the killer's ciphers, a short 13-character one, remains unsolved.",
    [
      "Mailed 8 November 1969",
      "Solved 5 December 2020",
      "408-symbol cipher cracked in 1969",
    ],
    ['voynich'],
  ),
  'bermuda-triangle': dd(
    "The name was popularised in 1964 by writer Vincent Gaddis in a magazine article, and Charles Berlitz's 1974 book made it famous. In 1975, researcher Lawrence David Kusche went back to the original newspaper and official reports for each story and found that many details had been left out or invented. Insurers like Lloyd's of London have not found the region to be unusually dangerous.",
    "Flight 19, five Navy bombers lost in December 1945, was a training flight in which the leader became disoriented, and the rescue plane that went looking for them probably exploded. The area has heavy traffic, sudden storms and the strong Gulf Stream current, which can carry wreckage away quickly.",
    [
      "Term coined by Vincent Gaddis in 1964",
      "Kusche's debunking book: 1975",
      "Flight 19 lost on 5 December 1945",
    ],
    ['mary-celeste'],
  ),
  'nazca-lines': dd(
    "The lines are on a desert plateau in southern Peru, and UNESCO recognised the Nasca and Palpa geoglyphs as a World Heritage Site in 1994. People made them by removing dark, iron-stained surface stones to show lighter ground a few centimetres below. Maria Reiche spent decades studying and protecting them from the 1940s.",
    "In 2024, a study using AI to scan aerial images found 303 previously unknown figures. Experiments show that small groups with wooden stakes and cords could make such drawings, and nothing supports the idea that they needed outside help.",
    [
      "Made between about 500 BCE and 500 CE",
      "UNESCO World Heritage Site since 1994",
      "303 new figures reported in 2024",
    ],
    ['gobekli-tepe'],
  ),

  // ───────────────────────────── WEIRD ─────────────────────────────
  'unicorn-scotland': dd(
    "The unicorn was a supporter of the Scottish royal arms by the 15th century, and in the late 1400s James III was issuing a gold coin called the unicorn. In heraldry, a unicorn was often shown chained, because it was said to be so powerful that only a king could control it. After 1603, when the crowns united, the royal arms of the UK gained a lion on one side and a unicorn on the other.",
    "A real huge one-horned rhinoceros, Elasmotherium, lived in Siberia until about 36,000 years ago according to a 2018 study. In medieval Europe, narwhal tusks were sold as unicorn horns at enormous prices.",
    [
      "Supporter of the Scottish royal arms by the 15th century",
      "James III's gold unicorn coin: 1480s",
      "Elasmotherium survived until about 36,000 years ago",
    ],
  ),
  'sharks-trees': dd(
    "The earliest tiny scales that may belong to shark-like fishes are about 450 million years old. The Gilboa fossil forest in New York, with trees such as Wattieza, is about 385 million years old, and Archaeopteris, which looked like a modern tree, appeared at about the same time. Before that, land plants were small.",
    "Greenland sharks are among the longest-lived vertebrates; a 2016 study estimated that the oldest one was between 272 and 512 years old. Sharks are not all identical to ancient forms, as the species of today evolved long after the first ones.",
    [
      "Shark-like scales about 450 million years old",
      "Earliest forests about 385 million years ago",
      "Greenland shark age estimate: 272 to 512 years",
    ],
    ['immortal-jellyfish'],
  ),
  'chess-atoms': dd(
    "Claude Shannon, the founder of information theory, estimated in his 1950 paper that there are roughly 1,000 possibilities for a pair of moves (one by each side) and a typical game lasts about 40 such pairs, which gives a number around 10 to the power of 120. This is a rough lower bound called the Shannon number. The number of legal chess positions is far smaller, estimated at roughly 10 to the power of 44.",
    "Deep Blue beat world champion Garry Kasparov in 1997, but not by solving chess; it searched deeply and evaluated positions. Checkers was solved in 2007, with all perfect play shown to end in a draw, but chess remains far too large.",
    [
      "Shannon number: about 10^120 games",
      "Atoms in the observable universe: about 10^80",
      "Deep Blue beat Kasparov in 1997",
    ],
    ['alphago-37'],
  ),
  'fulgurite': dd(
    "The name comes from the Latin word for lightning, fulgur. When a bolt strikes sand, the intense heat melts quartz grains, which cool into a glassy tube within a fraction of a second. Charles Darwin described these 'lightning tubes' on the Beagle voyage in the 1830s.",
    "A 2021 study of a fulgurite from Illinois found a rare phosphorus mineral that forms in lightning strikes, which led researchers to suggest that lightning could have helped supply reactive phosphorus on the early Earth. Fulgurites can also record where and when lightning struck in the past.",
    [
      "Needs temperatures above about 1,700 °C",
      "Darwin described them in the 1830s",
      "2021 study found the mineral schreibersite in one",
    ],
    ['lightning-rate'],
  ),
  'human-glow': dd(
    "Reactive oxygen molecules produced by normal metabolism react with fats and proteins and release tiny amounts of light, the same type of process behind ultra-weak photon emission from plants and animals. The 2009 study by Kobayashi and colleagues used cooled, highly sensitive cameras to photograph volunteers in total darkness. The glow follows a daily rhythm that is lowest in the morning and highest in the late afternoon.",
    "The light is far too dim for eyes to detect, and different from the bioluminescence of fireflies. Researchers study it as a possible non-invasive sign of oxidative stress in tissues.",
    [
      "Published in PLoS ONE, 2009",
      "Peak glow late afternoon, lowest in the morning",
      "About 1,000 times fainter than the eye can see",
    ],
    ['microbes-cells'],
  ),
  'molasses-flood': dd(
    "The tank of the Purity Distilling Company, about 15 metres tall and 27 metres wide, burst on 15 January 1919. The molasses was stored to make industrial alcohol, which was used in munitions and, after Prohibition began, other products. Investigators found the tank was poorly built, with thin steel, and it had never been properly tested.",
    "The molasses ran at up to about 35 mph at first, then slowed and thickened as it cooled in the winter air, trapping people and making rescue slow. The disaster led to one of the earliest large class-action lawsuits in Massachusetts, and it is often credited with making engineering sign-offs on building plans more standard.",
    [
      "Date: 15 January 1919, North End, Boston",
      "About 2.3 million gallons released",
      "21 people killed",
    ],
  ),
  'headless-roach': dd(
    "Cockroaches do not rely on the head for breathing, because air enters through tiny holes called spiracles along the body. Their circulatory system is open, so the neck wound clots and little blood is lost. Each body segment has its own cluster of nerve cells, so the body can still move and respond to touch.",
    "Classic experiments in the 1960s showed that headless insect legs can even learn to avoid an electric shock. A famous bird case is Mike the Headless Chicken, who lived for about 18 months in the 1940s after losing most of his head but keeping part of his brain stem.",
    [
      "Breathe through spiracles on the body",
      "Roaches can survive about a month without food",
      "Headless roach dies of thirst or infection",
    ],
  ),
  'strawberry-banana': dd(
    "To a botanist, a berry is a fleshy fruit from a single ovary whose seeds are inside the flesh. By that rule, bananas, grapes, tomatoes, kiwis and even avocados count, while raspberries and blackberries are clusters of tiny fruits called drupelets. The strawberry's red flesh develops from the base of the flower, and the real fruits are the little yellow 'seeds' on the outside.",
    "The banana 'tree' is not a tree, but a giant herb with a trunk made of tightly rolled leaf bases. The Cavendish bananas sold around the world are sterile clones, grown from cuttings, and a fungal disease called Panama disease threatens them as it wiped out the earlier Gros Michel variety.",
    [
      "True berry: one ovary, seeds inside the flesh",
      "Strawberry is an accessory fruit with seeds outside",
      "Cavendish bananas are sterile clones",
    ],
  ),
  'acoustic-kitty': dd(
    "The programme was run in the 1960s by the CIA's technical branch, and declassified documents confirm that it existed and that the cat was fitted with a battery, microphone and antenna. Training the animal to go where wanted was the main obstacle, because it simply wandered off when hungry or distracted. The project was ended in 1967 after years of work and a large expense.",
    "The CIA also built a robotic dragonfly called the Insectothopter in the 1970s, and the agency has used pigeons with cameras. Animal spies are not new, because a German pharmacist, Julius Neubronner, patented a pigeon camera in 1908.",
    [
      "Run in the 1960s by the CIA",
      "Cancelled in 1967",
      "Insectothopter robot dragonfly: 1970s",
    ],
    ['mincemeat'],
  ),

  // ───────────────────────────── SPOOKY ─────────────────────────────
  'sedlec': dd(
    "The ossuary is in Kutná Hora, east of Prague. According to the story, in 1278 the abbot of the Sedlec monastery brought soil from Golgotha, and the cemetery became a sought-after burial place. The Black Death in the 14th century and the Hussite wars in the early 1400s then filled it, and bones were stacked in the chapel.",
    "In 1870 the Schwarzenberg family hired woodcarver Frantisek Rint to organise the bones, and he even signed his work in bone. The chandelier in the centre is said to contain at least one of every bone in the human body.",
    [
      "Estimated 40,000 to 70,000 people's remains",
      "Rint's arrangement: 1870",
      "Part of a UNESCO site (Kutná Hora) since 1995",
    ],
    ['bone-house'],
  ),
  'safety-coffins': dd(
    "In the late 1700s and 1800s, doctors had few reliable ways to tell death, and newspapers published stories of people said to have been revived. The first 'waiting mortuary' in Germany opened in Weimar in 1792, where bodies were watched for signs of life until decay began. Inventors patented coffins with bells, tubes and other devices, such as a design by Franz Vester in the US in 1868.",
    "The phrase 'saved by the bell' is said by some to come from these coffins, but it really comes from boxing. George Washington asked in his final instructions that he not be buried until three days after his death.",
    [
      "Waiting mortuaries: Weimar, 1792",
      "Vester's burial case patent: 1868",
      "Edgar Allan Poe's 'The Premature Burial': 1844",
    ],
    ['hair-nails'],
  ),
  'vampire-graves': dd(
    "Archaeologists have found deviant burials in many places, such as skeletons with bricks or stones in the mouth from a 16th-century plague burial site in Venice. Stones, sickles and iron stakes were meant to stop the dead from rising or spreading disease. The Sozopol skeletons were found at a monastery site in 2012.",
    "Decomposition can make bodies look disturbingly alive, with bloating and fluid at the mouth, and such sights probably fed the fear. In the New England 'vampire panic' of the 1800s, families even dug up relatives who had died of tuberculosis, as in the 1892 case of Mercy Brown.",
    [
      "Sozopol finds: 2012, Bulgaria",
      "Venice plague burial with brick in mouth (2009 study)",
      "Mercy Brown exhumation: Rhode Island, 1892",
    ],
    ['hair-nails', 'safety-coffins'],
  ),
  'infrasound-ghost': dd(
    "Vic Tandy, an engineer working in Coventry, felt uneasy in a lab and saw a grey blur out of the corner of his eye. When he clamped a fencing foil in a vice, it vibrated, and he traced the source to a fan. He proposed that sound around 19 Hz, below the 20 Hz limit of normal hearing, might cause such feelings.",
    "In a 2003 concert in London, a hidden 17 Hz tone was played during some pieces and listeners reported more unusual feelings such as chills and anxiety. The results are interesting, but so far there is no proof that infrasound explains actual haunted places, so it remains a theory.",
    [
      "Tandy's report: 1998",
      "Infrasound is below about 20 Hz",
      "2003 London concert experiment used 17 Hz",
    ],
    ['sleep-paralysis'],
  ),
  'sleep-paralysis': dd(
    "A 2011 review by Sharpless and Barber pooled many studies and found that about 8% of people in general, and around 28% of students, report at least one episode. During REM sleep, the brainstem blocks signals to your muscles so you do not act out dreams. In sleep paralysis, awareness comes back while the block is still on.",
    "People often report the sense of an intruder or pressure on the chest, and similar experiences appear in folklore worldwide: the 'Old Hag' in Newfoundland and kanashibari ('bound in metal') in Japan. The English word nightmare comes from an old word for an evil spirit that sat on sleepers' chests.",
    [
      "About 8% of people have had it (2011 review)",
      "REM sleep blocks muscle movement",
      "Fuseli's painting The Nightmare: 1781",
    ],
    ['infrasound-ghost'],
  ),
  'salem': dd(
    "The trials took place in 1692 and 1693 in Massachusetts. Bridget Bishop was the first person hanged, on 10 June 1692, and Giles Corey was pressed to death on 19 September after refusing to enter a plea. Spectral evidence, which was testimony that an accused person's spirit had attacked someone, was accepted until the governor ended the special court in October.",
    "The ergot theory, proposed in 1976, is mostly rejected by historians because the symptoms do not fit well. Elizabeth Johnson Jr. was only formally exonerated in 2022, after a campaign by a school class and their teacher.",
    [
      "19 people hanged, Giles Corey pressed to death",
      "Special court ended in October 1692",
      "Last person exonerated: Elizabeth Johnson Jr., 2022",
    ],
    ['dancing-plague'],
  ),
  'jack-o-lantern': dd(
    "Samhain was celebrated on 31 October to 1 November, marking the move into the dark half of the year. The tale of Stingy Jack, a trickster who fooled the Devil and was left wandering with a coal in a hollowed turnip, gave the lantern its name. The phrase 'jack-o'-lantern' was also an old name for a night watchman and for the will-o'-the-wisp lights seen over marshes.",
    "In parts of England, a lantern festival called Punkie Night, with carved root vegetables, is still held in Somerset in late October. Pumpkins are native to the Americas, and large numbers of Irish emigrants moved to the US during the Great Famine of the 1840s.",
    [
      "Samhain: 31 October to 1 November",
      "Pumpkins are native to the Americas",
      "Punkie Night in Somerset: carved root-vegetable lanterns",
    ],
  ),
  'tut-curse': dd(
    "Howard Carter's team found the tomb's steps in November 1922, and the burial chamber was opened in February 1923. Lord Carnarvon, who funded the work, died on 5 April 1923 in Cairo after an infected mosquito bite turned into blood poisoning. A few weeks earlier the novelist Marie Corelli had warned in the press about punishment for disturbing the tomb, which fed the legend.",
    "No curse inscription of the kind the newspapers described has been found in the tomb. In the 2002 study, those present at the opening lived on average for decades afterwards, and Carter himself died in 1939, 16 years after the opening.",
    [
      "Tomb entrance found: November 1922",
      "Carnarvon died: 5 April 1923",
      "Carter died in 1939",
    ],
    ['cleopatra-timeline'],
  ),
  'hair-nails': dd(
    "After death, the body loses water, and the skin around the nails and the face shrinks back. This reveals more of the nail and the hair, making them look longer. Living hair grows about 1 cm a month, and fingernails grow about 3 mm a month, and both need cells that are constantly nourished by blood.",
    "Morticians sometimes moisturise the skin so the effect is less noticeable. Cells keep some activity for a short time after death, but there is no sustained growth.",
    [
      "Hair: about 1 cm a month while alive",
      "Nails: about 3 mm a month while alive",
      "Growth needs glucose and oxygen from blood",
    ],
    ['vampire-graves'],
  ),
  'bone-house': dd(
    "Hallstatt sits between a lake and a steep mountain, so the graveyard was tiny. Bodies were dug up after 10 to 15 years, the bones were cleaned and bleached in the sun, and skulls were placed in the Beinhaus, or bone house, beside the church of St. Michael. The Church allowed cremation again in 1963, which made the practice less necessary.",
    "Roughly 1,200 skulls are stored there, and over 600 are painted with names and symbols like ivy and roses. Hallstatt also gave its name to the Hallstatt culture, an early Iron Age culture, because of its prehistoric salt mine.",
    [
      "About 1,200 skulls, over 600 painted",
      "Painting tradition from the 18th century",
      "Last skull added in 1995",
    ],
    ['sedlec'],
  ),
}
