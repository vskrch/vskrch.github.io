/* PART 4 of 9: weather. The usual weather of cities by month. */
/* WX: usual weather by city and month, with no network.
   The page gives a city (or a sentence), a month and an hour. It gets back a temperature, a rain word and a wind word.
   The answer is NOT a forecast. Its label always starts with "Usual for". The person can correct it.
   One row of the table = one city: name|country|latitude|longitude|other names|60 characters|source letters.
   The 60 characters are 12 months x 5 characters: two for the mean daily high (base 36, value + 60, whole degrees Celsius),
   one for high minus low, one for the days with rain or snow in the month, one for the mean wind speed in km/h.
   Source letters: 1st = where high and low come from, 2nd = rain days, 3rd = wind.
     n  weather-station months 2011-2025, USA: NOAA NCEI, through Wikimedia Commons (CC0)
     w  weather-station months, other countries, through Wikimedia Commons (declared CC0 there; check the upstream source before commercial use)
     e  daily normals of Environment and Climate Change Canada, through Wikimedia Commons (CC BY 4.0)
     f  Meteo-France SIM grid 1991-2020, through Wikimedia Commons (CC BY 4.0)
     r  an estimate from Claude's memory of published climate tables: not measured data, to be replaced
     p  NASA POWER model values 2015-2024 (about 50 km grid); o  ERA5 model values through Open-Meteo (CC BY 4.0). Not in the table yet: see tools/fetch_open.py
   An optional 4th letter m marks a city with a strong sea wind in the afternoon (set by hand): there the high comes about one hour after midday. */
(function (root) {
  'use strict';
  const TABLE = "New York|US|40.71|-74.01|NYC,New York City,Manhattan,Brooklyn,Queens,The Bronx,JFK|1t7bh1u7bh1z9ah259ch2a9cg2f9be2i8bd2h8ad2d89e2779e2189f1w6dg|nnr\nLos Angeles|US|34.05|-118.24|LA,L.A.,Hollywood,Santa Monica,LAX|29c5a29b5b29a6b2ba2c2b82c2ea0c2ga1c2ha0b2hb1b2fb2a2bb3a28b6a|nnrm\nChicago|US|41.85|-87.65|Chi-town,ORD|1o8ci1q9ai1x9bi23bdi2abdh2gccf2habe2ga9f2da9f26abg1x89h1s7ah|nnr\nHouston|US|29.76|-95.36|HTX|26cad28b8d2cb8e2fb8e2iaad2ma9b2na8a2ob8a2lb8b2hd6b2bc7c28b9c|nnr\nPhoenix|US|33.45|-112.07|PHX,Scottsdale|28d492ad2a2ed3a2je1b2ne1b2te1b2uc4b2tc4a2qc3a2le292ee2928c49|nnr\nPhiladelphia|US|39.95|-75.16|Philly,PHL|1t8bh1w9bh20aah26abh2cbbg2hbbe2kabd2i99d2fa9e2899e22a8f1x8cg|nnr\nSan Antonio|US|29.42|-98.49||26d6e28c7f2dd7f2gc7g2jb9f2ma6f2ob5e2pc4e2mc6d2hc6d2bc7d27b6e|nnr\nSan Diego|US|32.72|-117.16||279692795a2887b2973c2953c2a51c2c50c2e61b2e61b2c72a2aa4a27969|nnrm\nDallas|US|32.78|-96.81|DFW,Fort Worth|22b6i24b8i2ab8j2db8j2haai2ma7g2oa5f2oa5f2lb5f2fc6f28b6g24b7h|nnr\nSan Francisco|US|37.77|-122.42|SF,S.F.,San Fran,Frisco,SFO,Bay Area|2369c2478e247bf2576h2673i2771j2762k2861i2972g2983e2677d236bd|nnrm\nSeattle|US|47.61|-122.33||1x6ie1x6ie208he239fe27aae2aa9d2ec3d2eb5d2a99c247fc1z6id1w5jd|nnr\nDenver|US|39.74|-104.98||1vf6e1vf6f21f7f25g8g29fbf2ih7e2lh8d2kh6d2gh6d27g5d21g5d1wf4e|nnr\nBoston|US|42.36|-71.06|BOS,Cambridge MA|1r7bm1t9cm1w8bl229cl289ck2d9bi2h9ah2f89i2b89i268bj2099k1v8cl|nnr\nWashington|US|38.90|-77.04|DC,D.C.,Washington DC,Washington D.C.|1v8ag1y9bg23bah28abh2dadg2iaae2k9bd2j9ad2f99d2999d23a8e1z9af|nnr\nMiami|US|25.77|-80.19|Miami Beach|2d88f2f86f2g96g2h77g2j7bf2k7ie2l7id2l7kd2k7ie2i6ee2g7ae2e79f|nnr\nAtlanta|US|33.75|-84.39|ATL|20abg24bbg28bbg2cc9g2fa9f2jacd2ladc2kabc2ha7d2cb6d26b7e23abf|nnr\nDetroit|US|42.33|-83.05|DTW|1o7ej1q8cj1xabi23bdi2abdg2fbbf2haad2gaae2caae259cf1y9ag1s6di|nnr\nMinneapolis|US|44.98|-93.26|Twin Cities,Saint Paul,St Paul,MSP|1k89g1ma8h1u99i21acj29adi2fabg2haaf2gaag2ca8g2399h1u88h1n7ag|nnr\nLas Vegas|US|36.17|-115.14|Vegas|23a3b26b3d2ac3g2fc1i2jc1i2re0h2td3h2sd2f2nc2e2gc1c28b1c23a2b|nnr\nPortland|US|45.52|-122.68|Portland Oregon,Portland OR,PDX|1x7if1y7he219id25agc29bbc2cb8c2gd3c2hd3c2dc7b269eb207ic1w5je|nnr\nBaltimore|US|39.29|-76.61||1u9af1xbbf21bag28dbg2cbdf2hbbd2kbbc2ibbc2fbac29c9c22b8d1yabe|nnr\nSt. Louis|US|38.63|-90.20|St Louis,Saint Louis,STL|1t99h1wb9h23bci28bbi2ebcg2ja9e2la9c2ja9d2gb7d29b8e22b8f1x99g|nnr\nTampa|US|27.95|-82.46|Tampa Bay,St Petersburg FL|2aa8e2ca6e2ea5f2ha6f2j96e2k7fc2l8ib2l8hc2k8dc2i98d2e96d2c95e|nnr\nHonolulu|US|21.31|-157.86|Waikiki,Oahu,HNL|2f76f2f79g2g88h2h78i2h77j2i76k2j76l2j75j2j77i2j88g2h78g2g78f|nnr\nSalt Lake City|US|40.76|-111.89|SLC|1s8ac1v99d21bae25c9f2bd9f2jf3f2ne4f2ld5e2ge5e27c6d1za7d1s8ac|nnr\nSacramento|US|38.58|-121.49||23b8a25c7b27c9d2be5e2fg3e2ki1e2mi0e2lh0d2jh1b2ef3a27d6a22b9a|nnr\nCincinnati|US|39.13|-84.51||1s9dg1vacg21bcg27cdg2cbee2hcbd2iabb2hb8b2fc9c28bac20aad1w9df|nnr\nOklahoma City|US|35.47|-97.52|OKC|1yd5k20d6l27e6l2ad8m2ebbl2kc7j2mc6i2md7i2id6j2cd7j25d5j20c6k|nnr\nTucson|US|32.22|-110.93||28g4c29f3d2dg3d2ih1e2lg1e2rg2d2read2qe7d2oe5d2jg2d2dg3d28f4c|nnr\nAlbuquerque|US|35.08|-106.65|ABQ|1xc3c21e3e26f3f2af2h2fg3g2lf3f2me9e2le7e2he6d2ad4d23d3d1xc4c|nnr\nEl Paso|US|31.76|-106.49||23e3d27g2e2bf2g2gg1h2kf2g2pe3e2pe8d2od8d2kd5c2gf3c28e3c24e4d|nnr\nFresno|US|36.75|-119.77||23a7826c6929d8a2de3b2hf2b2ng0c2qh0c2pg0b2mg192fe2828d4822968|nnr\nTulsa|US|36.15|-95.99||1yd6g20d7h26c8i2acaj2ebci2kb7g2nc7f2mc8f2jd6f2cd8f25d6f20c7g|nnr\nRichmond|US|37.55|-77.46|Richmond VA|1xbad20cad24cbe2adae2eccd2ibbc2kacb2jbbb2gbab2ab8b24c8c20bac|nnr\nAnchorage|US|61.22|-149.90||1k69a1m7ab1p87b1v86c2297c2689c277cc267gc216hb1v6bb1m5ab1l6ca|nnr\nReno|US|39.53|-119.81||1xc691zd6a22d6c27f4d2bf5c2ih2c2ni2b2mi2a2hi2a2ah3922f491wb69|nnr\nBoise|US|43.61|-116.20||1s8bc1waad21bbe25d9f2be9f2hg5e2nh2e2lg2e2ff5d27d7d1ya9d1s8cc|nnr\nDes Moines|US|41.60|-93.61||1o98i1qa8j1zbaj25cbk2bbdi2hbbg2jb8e2ha9f2eb7g26b9h1ya7h1s97i|nnr\nSpokane|US|47.66|-117.43||1q6ee1r7be1yacf22b9f28c8f2cd7e2if3e2if3e2ce5d23b9d1u7dd1p5fe|nnr\nProvidence|US|41.82|-71.41||1s9bi1tabi1xabi23bdi29bch2dabg2haaf2ga9f2ca9f26abf20a9g1v9ch|nnr\nSan Juan|PR|18.47|-66.11|San Juan Puerto Rico,Puerto Rico|2h6kd2h6jd2h6he2i6ge2j6je2k6hf2k6lf2k6le2k6jc2k6jb2j6lc2h5mc|nnr\nAlbany|US|42.65|-73.76|Albany NY|1p9bf1rabf1wbag23cdg2accf2eccd2hbcc2gcbc2cc9d25bcd1yabe1s8ee|nnr\nSyracuse|US|43.05|-76.15||1o8ih1q9hh1vafg22bgg2adef2ecce2hbcd2gcbd2ccae25age1y9ff1s7jg|nnr\nHarrisburg|US|40.27|-76.88||1s9bd1u9bd1zabe26cce2baed2gbcb2jaba2haba2ebab27a9b20a8c1v8bc|nnr\nBridgeport|US|41.18|-73.19||1s8bl1t8bl1x8bk239ck289cj2e9bh2h8ag2g89h2d98i279aj2098k1v7dk|nnr\nStockton|US|37.96|-121.29||23b8a26e6b28dac2cf5d2gh2d2lj1e2nj0e2nj0d2ki1b2fh2a27e6a22a9a|nnr\nTallahassee|US|30.44|-84.28||26d9b29d8b2df8c2gf8c2jd8b2lbe92mbh82mbg82kb992he592bd6a28c9a|nnr\nPortland, Maine|US|43.66|-70.26|Portland ME|1p9bf1qabf1u9bf20acf26ace2bacd2fabc2eaad2aa9d24abe1xa9e1s9ef|nnr\nKey West|US|24.56|-81.78|Florida Keys|2c57j2e65j2f64j2g45j2i58i2j5ag2k5cf2k5fg2k5eh2i5di2f47i2e57j|nnr\nAtlantic City|US|39.36|-74.42||1vabi1xaci20abi26cci2bbbg2gcaf2jabd2iabe2eaae29baf22c8g1ybah|nnr\nSioux Falls|US|43.54|-96.73||1mb7h1nb7i1wc8j23dak29ccj2gdbh2ic8g2gcag2dd7h25d7h1wc5h1oa7h|nnr\nBillings|US|45.78|-108.50||1ra6l1qbak1xc8j22dai27cdh2eeag2kg7f2if7g2df6g23c8h1wb6i1ra7k|nnr\nFairbanks|US|64.84|-147.72||18a851cc971lg681vd5a25d6a2abab2bbcb279fa21ac91r8a81e9a71a9b6|nnr\nJuneau|US|58.30|-134.42||1q5me1q6ge1s7gd1x8id229hd258ic267hc268jd227me1x6mf1r5lf1q5le|nnr\nDuluth|US|46.78|-92.11||1h8bi1ja9i1ra9j1w9dj25cci2bcch2ecbg2cabh28abh209di1r8ci1k7bi|nnr\nFlagstaff|US|35.20|-111.65||1ue7a1wf6b1zf7c24i4d28j4c2fk3b2ghda2fgda2ci7a26i5a20h4a1vf7a|nnr\nLansing|US|42.73|-84.56||1n7fi1p9ci1wbch22cdh29cdg2fcbe2hc9d2fb9e2cc9e25bdf1x9bg1r6eh|nnr\nToronto|CA|43.71|-79.40|YYZ|1m8fi1n9ci1s9ch20bdh27ccg2ccbe2fcbd2ecae29bbe22acf1v8dg1p8fh|eer\nMontreal|CA|45.51|-73.59|Montréal,YUL|1i9hg1k9eg1q9eg1zadg27bef2bbde2ebcd2dbbd28bbe21ade1t7ff1m9gf|eer\nVancouver|CA|49.25|-123.12|YVR|1u6kc1w6gc1y7id218fd248dd278bc2a96c2a97c2798b227gb1x6kb1u5kc|eer\nCalgary|CA|51.05|-114.09|YYC|1lc7e1oc7f1sc9f1zd9g24dbf28def2bede2bebe26e9e20d7e1rc8e1nc7e|eer\nEdmonton|CA|53.55|-113.47|YEG|1gbac1jb8d1pb9d1zd8e25ebd29ded2acfc2aecc25eac1zd8c1ob9c1ib9c|eer\nOttawa|CA|45.41|-75.70||1i9he1k9de1q9de1zace27bdd2cbdc2ebcb2dbbb28bcc21aec1t8fd1l8hd|eer\nWinnipeg|CA|49.88|-97.15||1bach1gb8h1na9i1yc7i27ebh2bcdg2edbf2ddbg27dbg1zb9h1n9ah1e9ch|eer\nQuebec City|CA|46.81|-71.21|Québec,Quebec,Ville de Québec|1gahf1iaef1o9df1w9cf25cge2abed2dcdc2bbdc26bed1z9ed1r7ge1j8je|eer\nHalifax|CA|44.64|-63.58||1najj1n9fj1r9fi1w9fi23beh28adf2cabe2b9bf27aaf219cg1v8fh1p8hi|eer\nVictoria|CA|48.44|-123.35|Victoria BC|1v6jc1w7fc1z9hb219db25aca27aaa2ab592ab5927b8a229ea1x6jb1v6jb|eer\nSaskatoon|CA|52.13|-106.67||1caaf1ga7g1na8g1zd8h26dag2becf2debe2ce9e26e8f1zd7f1m98f1faaf|eer\nRegina|CA|50.45|-104.62||1dbbj1ha8j1oa9k1zd8k27ebj2bdeh2eebg2deah27e9h1zd8i1ob8i1gbbj|eer\nSt. John's|CA|47.56|-52.71|St Johns,Saint John's|1n8mq1n8jp1p7ko1t7hn1z9hm24afk289ej289ek248gl1y7jm1u7kn1p6mp|eer\nTokyo|JP|35.69|139.69|東京,Tōkyō|1y85b1z86b239ac289ac2c8bc2f8db2j7cb2k79b2g7ca2b7ba2688a2086b|wrr\nSapporo|JP|43.07|141.35||1n6j91p7fa1t6dc2089d2799c2a89c2f87b2f7ab2c9aa248da1x7ea1q6h9|wwr\nSendai|JP|38.27|140.87||1u75b1v75b2097c2498c2a98b2c79a2g7e92h7e92d7c9288892394a1x86a|wwr\nKagoshima|JP|31.57|130.55||2298b2399b279bb2b9ab2e8bb2g7ga2k7ea2l7ba2i6ca2e87a2989a2497b|wwr\nBeijing|CN|39.91|116.40|Peking,北京|1q91a1ub3b22c3b2ad4c2gd5b2jb992k9b82j9a82fa7827b481za391s919|wwr\nShanghai|CN|31.22|121.46|上海|1x79c1y7ac238bd2999d2e9bd2g7fc2l7dc2l7dc2g6bb2b77b268ab1z87c|wwr\nHong Kong|HK|22.28|114.17|HK,HKG,香港,Kowloon|2746e2859e2b5bd2e4cd2h4fd2j4jc2k5ic2k5hd2j4fd2h58e2d46e2845e|wrr\nWarsaw|PL|52.23|21.01|Warszawa|1p4ae1r67e1x96d23b7d28b9c2db9c2daab2da8b28a8c2287c1w57d1s58d|wwr\nSzczecin|PL|53.43|14.55||1r4ie1t6de1x9bd23bad27bcc2bbbc2caeb2dbdb28abc227ec1w5dd1t4hd|wwr\nReykjavik|IS|64.14|-21.90|Reykjavík|1r5eo1s5dn1t6em1w6cl1y6aj216bi236ag225ch206dj1w5fk1t4dl1r5en|wrr\nParis|FR|48.85|2.35|Paname|1v3ae1w49e2069e2489e277ad2b88d2d87c2d87c2988c2469c1z4ad1w4bd|frr\nLyon|FR|45.75|4.85||1u49b1w68b2188c2489c287bc2c88b2f97b2f97b2a97a257aa1z69a1v49b|frr\nMarseille|FR|43.30|5.38|Marseilles|2066h2175h2485i2676i2a75h2e73h2g71g2h82g2d84f2976f2466g2166g|frr\nToulouse|FR|43.60|1.44||1x59d1y68d2289e259ae288ad2d97d2f95c2f96c2ca7b2788b2169c1y69c|frr\nNice|FR|43.70|7.27|Côte d'Azur,Cote d Azur|2176c2175c2375d2567d2965c2d64c2g72b2g72b2d85b2977b2467b2166c|frr\nBordeaux|FR|44.84|-0.58||1y6cd1z79d239ad259bd299ac2c88c2e97b2fa7b2ba8b278bb216cc1y5cc|frr\nLondon|GB|51.51|-0.13|LDN,Greater London,Heathrow,LHR|1w5cg1x6ag2089f2399f2698e2aa8e2ca8d2b98d2898e247be1z6bf1x6bf|rrr\nSingapore|SG|1.29|103.85|SG|2i6da2j7992k7d82k7f72k6f72j5d82j6e82j6e72j6d72j6f62j7j72i6j9|rrr\nAustin|US|30.27|-97.74|ATX|25c8e27c8e2bc9f2fc7f2jb9e2mb7e2oc5d2pd5d2lc7c2gc7c2ac7d26c8d|rrr\nNew Orleans|US|29.95|-90.08|NOLA|2599e2799e2a98e2e97e2i98d2k8db2l8fa2l8eb2j8ab2f97c2aa7d2699d|rrr\nNashville|US|36.17|-86.78||1xabe20bbe25cce2adbe2fccd2jcab2kbaa2kb9a2hc8b2bd8b24c9c1zabd|rrr\nOrlando|US|28.54|-81.38|Disney World|2ac7d2cc6d2ec7e2gc6e2jb8d2k9gc2l9hb2l9hb2k9ec2ha8c2eb6c2bb7d|rrr\nPittsburgh|US|40.44|-80.00||1r9hg1taeg1ybef25def2acde2fccc2hcbb2gcac2cc9c25bbd1zace1t8gf|rrr\nCleveland|US|41.50|-81.70||1q7gj1r8ej1w9ei23aei29bdg2eabf2hbad2gaae2caaf259cg1y7dh1s6gi|rrr\nKansas City|US|39.10|-94.58|KC,KCMO|1sa6h1vb6i21b9i27cbj2cbch2haag2kb9e2jb8f2fc8f28c8g20a7g1ua6h|rrr\nCharlotte|US|35.23|-80.84||1zbac21b9c26dad2ad9d2fdac2ibbb2kbba2jbaa2gb7a2bd7a25d8b20b9b|rrr\nSan Jose|US|37.34|-121.89|Silicon Valley,San José CA|239a925aaa27a9b29b5c2cc3c2fd1d2gd0d2gd0c2fc1b2cc3a26a7a239a9|rrr\nIndianapolis|US|39.77|-86.16|Indy|1q8ch1t9ah1zbch26cdh2bbdf2gbbe2ibac2hb9d2ec8d27c9e1z9af1t8cg|rrr\nColumbus|US|39.96|-83.00||1r8ef1t9cf1zbdf26cef2bcee2gccc2ibbb2hb9b2ec8c27cac20abd1u8de|rrr\nBerlin|DE|52.52|13.41||1r5af1t69f1x89e23a7e28b9d2ba9d2da9c2da8c2898d2278d1w59e1s4be|rrr\nMadrid|ES|40.42|-3.70||1y96a20a5b24b5b26b7c2bc7c2hd4b2le2b2kd2a2fc3a28979229791y87a|rrr\nRome|IT|41.89|12.51|Roma|2097b21a7b24a7c27b8c2cb6c2gb4b2jc2b2jb2b2fb6a2aa8a2599a2198b|rrr\nBarcelona|ES|41.39|2.16|BCN,Barna|2294c2394c2595d2796d2a85c2e84c2h82b2h85b2e85b2a87b2695b2395c|rrr\nAmsterdam|NL|52.37|4.89|AMS|1u5dl1v6ak1y7bk2299j2699i289ah2a9ag2a9ah278ch237di1y6dj1v5dk|rrr\nBrussels|BE|50.85|4.35|Bruxelles,Brussel|1u5dg1v6bg1z8cf239af269be299ad2b9ac2b9ac278ad237bd1y6de1u4df|rrr\nVienna|AT|48.21|16.37|Wien|1r57e1u77e1z98f25b7f29a9e2db9e2fb9d2fb8d2997c2386c1x68d1s58d|rrr\nZurich|CH|47.37|8.55|Zürich,Zuerich|1s5a91u7991z9ba23aaa27ac92bac92dac82cab828998227a81w6a81s4b9|rrr\nGeneva|CH|46.20|6.15|Genève,Genf|1t6991v88920a9a24b9a28bba2cb992fc892ec8929a88238a81x7a81t5a9|rrr\nMunich|DE|48.14|11.58|München,Muenchen|1r6ab1t89b1yabb23bab27bca2bbda2dbc92cbb928ba9229991w7aa1s6ba|rrr\nHamburg|DE|53.55|9.99||1s5ch1t6ah1x8bg22a9g26aaf29abe2bacd2babe279be217bf1w5cg1t5dg|rrr\nFrankfurt|DE|50.12|8.68|Frankfurt am Main|1t6ad1u78d1z99d24b8d28b9c2cb9c2eb9b2ec8b29a8b2389b1x6ac1t5bc|rrr\nMilan|IT|45.46|9.19|Milano|1v7671y95723a6827a882ca982ga782jb582ia682d96726787207871v667|rrr\nLisbon|PT|38.73|-9.15|Lisboa|237ae2479e2788f2889f2a86f2e92g2ga1g2ha1f2f94e2b89d266ad236be|rrr\nDublin|IE|53.33|-6.25||1w6dk1x7aj1y7bj207ai238bh268ag288bf277bg257ag227bh1y6ci1w5dj|rrr\nEdinburgh|GB|55.95|-3.20||1v6dm1w7al1y8al2089k238aj257ah278ag278bh258ai217cj1y7ck1v6cl|rrr\nManchester|GB|53.48|-2.24||1v5dh1w6ah1y7cg218ag248af278be298bd288ce268be226ef1y6eg1v5eg|rrr\nStockholm|SE|59.33|18.07||1o4ad1p57d1s67c1y86c2497c2998b2b99b2a89b2469c1y59c1t4ac1q4ad|rrr\nCopenhagen|DK|55.68|12.57|København,Kobenhavn|1r4bl1r48k1u69k1z87j2488i2789h2a8ag2a9ah257ai205bj1v4bk1s4bk|rrr\nOslo|NO|59.91|10.75||1o5a91p6791t78a1z98a25a9a29aaa2baba299ba248991x6b91s5a91o599|rrr\nHelsinki|FI|60.17|24.94|Helsingfors|1n5cf1m59f1q68e1w87e2397d2788d2a88c287ad2379d1x6be1s5ce1p5cf|rrr\nPrague|CZ|50.09|14.42|Praha|1q57d1s76d1x97d23b6d28c9c2bb9b2db9a2dc8a28a7b2296b1v67c1r57c|rrr\nBudapest|HU|47.50|19.04||1r57a1u76a1z86b25a6b2aa8a2eb8a2gb792gb692a969248591w5791r47a|rrr\nAthens|GR|37.98|23.73|Athina|2169c2278c2477c2885c2d93d2i91d2l91e2l91d2h92d2b75c2667c2369c|rrr\nIstanbul|TR|41.01|28.95|İstanbul,Constantinople|1x6di1x6ch207ag2488f2986f2e95g2h93g2h83g2d85f2878f236ag1z6dh|rrr\nMoscow|RU|55.75|37.62|Moskva|1k5id1k6fd1r8dc1z9bc27bbb2aada2dbc92aaca249ca1w5db1p4fc1l5ic|rrr\nSt Petersburg|RU|59.94|30.31|Saint Petersburg,St. Petersburg,Sankt-Peterburg|1l5hc1l5ec1q6db1x8bb249ba288da2b8d9298ea236fa1w4gb1q3hb1n4ic|rrr\nKyiv|UA|50.45|30.52|Kiev|1n59b1p68b1u78b23a8b29a9a2dbaa2fb992eb7928a89218791t59a1o4aa|rrr\nBucharest|RO|44.43|26.11|București,Bucuresti|1r7691u96920b6a26c7a2cd892gd892id682ie582cc4725b571y8681s778|rrr\nVenice|IT|45.44|12.33|Venezia|1v7691x8592196a2598a2a98a2e9992ha692ga692ca6826878207781w769|rrr\nSeville|ES|37.38|-5.97|Sevilla|24a6926b5a2ad5a2cd6b2ge4b2lf1b2og0b2og0a2ke2a2ec6928a6925a79|rrr\nKraków|PL|50.06|19.94|Krakow,Cracow|1p6fb1r7eb1w8eb23bcb28bda2bbea2dbe92dbc9279ca229ca1v6ea1q5fb|rrr\nPorto|PT|41.15|-8.61|Oporto|229dd239bd259ad269cd288ad2c95d2d93d2ea3d2c96c299cc258dc227dd|rrr\nDubai|AE|25.08|55.31|DXB|2ca2c2ea3d2ga3d2lc1e2qd0e2sc0e2tb0e2ta0d2rb0c2nb0b2jb1b2ea2c|rrr\nAbu Dhabi|AE|24.45|54.40||2cb1c2eb2d2hc2d2md1e2qe0e2sd0d2ud0d2uc0c2sd0c2nc0b2ib0b2eb1c|rrr\nDoha|QA|25.29|51.53||2a92f2b92f2fa2g2lc1g2rd0g2ue0g2uc0g2tb0f2rc0d2nb0c2h90d2c91e|rrr\nRiyadh|SA|24.69|46.72||28b2b2bc1c2gd3c2ld4d2rd1d2ue0d2we0d2ve0c2se0b2ne0a2fc2a2ac2b|rrr\nTel Aviv|IL|32.08|34.78|Tel Aviv-Yafo,TLV|268dd268bd2888c2b83c2d71c2g70b2i70b2i60b2h71a2f83a2b87b278bc|rrr\nTehran|IR|35.69|51.42||1w9681za5924b6b2bc5c2hd3c2ne1b2pd1b2od0a2kd092dc2824a481y958|rrr\nCairo|EG|30.06|31.25||27a1c29b1d2cc1d2gd0e2ke0d2md0d2nd0c2mc0c2lc0b2ic0b2db1b2891c|rrr\nCasablanca|MA|33.59|-7.61||2588b2687b2887c2986c2a63c2d61b2e50b2f60b2e61a2c75a2988a2798b|rrr\nMarrakech|MA|31.63|-8.00|Marrakesh|27d5828c592bd692dd5a2he3a2lf1b2pg0b2pg1a2kd292gd482ab6827c58|rrr\nTunis|TN|36.82|10.17||2489e2598e2798f2aa6f2ea4f2jb2e2mc1e2mb1d2i94d2e96c2996d2588d|rrr\nLagos|NG|6.45|3.39||2la2a2l83b2l86b2k89c2j7ed2h6jd2g5fe2g59d2h6fc2i7db2k85b2k91a|rrr\nAccra|GH|5.56|-0.20||2k81c2l82d2l84d2k76e2j7af2h6ef2g57g2g64f2h66e2j77d2k83d2k82c|rrr\nNairobi|KE|-1.28|36.82||2ee4d2fe4d2fd8d2dafd2cacc2bb4b2ab3a2bc3b2ee3c2ec7d2caed2dc8d|rrr\nAddis Ababa|ET|9.02|38.75||2cg2a2cf4a2de8b2ddab2ddaa2bck929ar829ar92abl92be5a2bg1a2bg1a|rrr\nJohannesburg|ZA|-26.20|28.04|Joburg,Jozi|2ebfc2dbbc2cbbb29b7b27c3b24c1c25d1c28e1d2be3d2cd9e2dced2ecfd|rrr\nCape Town|ZA|-33.93|18.42||2ea3k2fb3i2db4h2bb7f28aaf26abe26bae26abf27a8h29a6i2cb4j2da4j|rrr\nKinshasa|CD|-4.33|15.31||2j9b62j9b62kad72kaf72j9b72ha172ga072ha172ja572j9a72j9g72i8e6|rrr\nDar es Salaam|TZ|-6.82|39.27||2k87c2k85b2k9bb2j8ia2i9db2ha5b2hb4c2hb4c2ib5d2jb6d2j99d2k8ac|rrr\nMumbai|IN|19.07|72.88|Bombay|2je092jd0a2lc0a2l90b2m71d2k6ee2i5ng2i5ld2j6eb2ma382md182ke09|rrr\nDelhi|IN|28.65|77.23|New Delhi|28c282cd292ie292pf2a2se3a2rb5a2n8aa2m8b92m9572le162gf072bf17|rrr\nBangalore|IN|12.97|77.59|Bengaluru|2gc092je192ld192mc392lb7b2h96d2g88f2g8ad2g89a2g9982f9482ea19|rrr\nChennai|IN|13.09|80.28|Madras|2h82a2j91a2l90b2n91b2p92c2p94c2n97d2n98c2m97a2k7b92i7b92h76a|rrr\nKolkata|IN|22.56|88.36|Calcutta|2ec152hc262mc272ob382oa682m7d82l7i82l7i72l7e62k8752ib152fc05|rrr\nHyderabad|IN|17.38|78.46||2he172ke182ne182qe292rd3b2ma7c2j8ae2i8ac2j9992jb672hc272ge07|rrr\nKarachi|PK|24.86|67.01||2ef182ge1a2kd1b2mb0d2n90f2n71g2l64i2k63f2l81c2ne092kg092gg18|rrr\nLahore|PK|31.56|74.35||27c252ac362gd362nf272re272sc472o9972n8962na452ke142ff1429d15|rrr\nDhaka|BD|23.71|90.41||2dc152gc262kc472ma882l8e82k6j82k6m82k6m72k6h62k8952ib252ec15|rrr\nColombo|LK|6.94|79.85||2j85a2k94a2k8892k7e92j5hb2i4hc2i4ce2i4bc2i5eb2i6j92i6g92i79a|rrr\nKathmandu|NP|27.70|85.32||27h2529g362dh472gg682hdc72hah72g8n62h9m62g9f52fe452bf1528g15|rrr\nBangkok|TH|13.75|100.50|BKK,Krung Thep|2ka272l9282m8482n8792m7g92l7g82l7h82l7k72k7l72k7i62k8662j917|rrr\nHo Chi Minh City|VN|10.82|106.63|Saigon,HCMC|2ka282la192m9292n95a2m8ga2l8la2k7ma2k7m92k7m82j7k72j8c72j968|rrr\nHanoi|VN|21.02|105.84|Ha Noi|28697295b72b5f82g6d82k8e82l7f82l7g82k6h72j6e72h7a62e7762a757|rrr\nKuala Lumpur|MY|3.14|101.69|KL|2k9d52lad52l9g52l9j52l8g52l9b52k8d52k8e52k8h52k8k52k8n52k9j5|rrr\nJakarta|ID|-6.21|106.85||2i6k82i6j82j6h72k7d72k7a72k7782k8582k8482l8582l8982k7e82j6h8|rrr\nManila|PH|14.60|120.98|Metro Manila|2i64b2j73b2k73c2m74c2m7ab2l6hb2j5la2j5la2j5ka2j5ha2j6ca2i67b|rrr\nTaipei|TW|25.05|121.53||275ea286da2a6e92e7e92h7e92k7f82n8c82m7e92j6d92f5ca2c5ca296ca|rrr\nSeoul|KR|37.57|126.98||1q8691t8691z97a26a8a2cb992f9a92h7g82i8f82e99728a67209981s888|rrr\nOsaka|JP|34.69|135.50||1y76a1y77a228aa289aa2d9aa2g8c92k8b92l7892h7a92b899268792077a|rrr\nKyoto|JP|35.02|135.75||1x8871y89722ab828ba82dbb82g9d72k9d72l9972h9b62b9962598620987|rrr\nGuangzhou|CN|23.12|113.25|Canton|26777276a72a6e72e6f72i7h72k7j72l7g72l7g72k8c72h8672d86729957|rrr\nShenzhen|CN|22.55|114.07||28769286992b6b92e5c92h5f92j5i82k5h82k6i82j6e92h7792d75929759|rrr\nChengdu|CN|30.67|104.07||1y77420785259b52bad62faf62h9f52i8h52i8f52e7f4296e4246841z764|rrr\nSydney|AU|-33.87|151.21||2e7cd2e7cc2d7dc2b8bb288cb258bb259ab2698c2899c2a8bd2c8cd2d7bd|rrr\nMelbourne|AU|-37.81|144.96||2ec8f2eb7e2cb9d289bc258dc227ed228fd238ge259fe28aef2abcf2cbaf|rrr\nBrisbane|AU|-27.47|153.03||2i9cd2i9dc2h9ec2fabb2cb9b2ab8a2ac6a2bd5b2ed6c2fb9d2g9bd2h9cd|rrr\nPerth|AU|-31.95|115.86||2jd2h2ke2g2id4e2ec7d2abbd27aed26ahd27bfe28adf2bb8g2fd5g2hd3h|rrr\nAuckland|NZ|-36.85|174.76||2c88f2c87f2b88e287be267ce236ff237gf237fg246dg267ch287ag2a79g|rrr\nWellington|NZ|-41.29|174.78||2867q2977p2768o2569n236bn216do206do216dp226br236cs256ar2769r|rrr\nMexico City|MX|19.43|-99.13|CDMX,Ciudad de México,Ciudad de Mexico,Mexico DF|2ag272cg282eg382ff792fec82dch82ccl72ccl72bbi62bda62ae362af27|rrr\nGuadalajara|MX|20.68|-103.35||2dh272fi182ij182kj192li382jef82gcm72gck72fbg62fd662fg262dg27|rrr\nMonterrey|MX|25.68|-100.32||29c492cd4a2fd4a2jd5b2lc7b2nc6b2nc4b2nc7a2kb9a2ga792cb4929b49|rrr\nCancún|MX|21.17|-86.85|Cancun|2g89f2h95f2i94f2k94f2l97e2m9cd2m9ac2nabc2mafd2k9gd2i8be2h9ae|rrr\nHavana|CU|23.13|-82.38|La Habana|2e86e2f95e2g94e2i94e2j97d2k9ac2k89b2k8ab2k9bc2i8bc2g87d2f86d|rrr\nBogotá|CO|4.61|-74.08|Bogota|28e9828dc828cg828bk827al927ai926aha27bf927bf827bk727bj728dd8|rrr\nMedellín|CO|6.25|-75.57|Medellin|2gbc62gbd62gah62gam62gao62gbj62hch62hci62gbl62fap62fam62fag6|rrr\nLima|PE|-12.04|-77.03||2e61c2f71c2e61b2c60b2a61b2852b2743b2634c2743c2851d2a51d2c60c|rrr\nQuito|EC|-0.23|-78.52||279d7279f7279j7279k7279g827a8927a5a28b5928bb928bh827ag8279e7|rrr\nSantiago|CL|-33.46|-70.65|Santiago de Chile|2ih0a2hh092fh182bg2726d4723c6623c6625d5727d382ae292eg192hh0a|rrr\nBuenos Aires|AR|-34.61|-58.38|Baires|2ia9e2ha8d2f99d2b99c2787c2487d2377d2697e2897e2baaf2ea9f2hb9e|rrr\nSão Paulo|BR|-23.55|-46.64|Sao Paulo,Sampa|2g9i92hag92g9e82fa982ca782ba682bb582dc592da892eaca2fada2gag9|rrr\nRio de Janeiro|BR|-22.91|-43.18|Rio|2i6ba2j78a2i7a92g6892e6792d6592d7592e75a2e78a2f69b2g6bb2h6ca|rrr\nCaracas|VE|10.49|-66.88||2ea492fb392gb2a2g95a2g9ba2f8g92f9f92f9e92g9c82f9c82f9982e979|rrr\nPanama City|PA|8.99|-79.52|Panamá,Ciudad de Panamá|2k94c2la2c2l92b2l96b2k8fa2j7g82j7f72j7f72j7h72i7i72i7h92j8aa|rrr\nMontevideo|UY|-34.90|-56.19||2ga6h2f96g2d96g2a96f2687f2387f2387f2487g2696h2997i2ca6i2fa6h|rrr";

  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DIM = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const SOURCE = {
    n: 'Weather-station records from 2011 to 2025 (NOAA).',
    w: 'Weather-station records from recent years.',
    e: 'Weather-station normals (Environment and Climate Change Canada).',
    f: 'Grid values for 1991 to 2020 (Météo-France).',
    p: 'Values of a weather model for 2015 to 2024 (NASA POWER).',
    o: 'Values of a weather model for recent years (ERA5, through Open-Meteo).',
    r: 'These numbers are an estimate. They are not measured data.' };
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  const c2f = c => c * 9 / 5 + 32, f2c = f => (f - 32) * 5 / 9;

  /* ---- the table ---- */
  const norm = s => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const CITIES = [], INDEX = new Map(), SHORT = new Set(), WIDE = [];
  TABLE.split('\n').forEach(line => {
    const p = line.split('|'); if (p.length < 7) return;
    const c = { name: p[0], country: p[1], lat: +p[2], lon: +p[3], aka: p[4] ? p[4].split(',') : [], d: p[5], src: p[6] };
    const i = CITIES.push(c) - 1;
    [c.name].concat(c.aka).forEach(a => { const k = norm(a); if (!k) return; if (!INDEX.has(k)) INDEX.set(k, i);
      if (/^[a-z]{1,3}$/.test(k)) SHORT.add(k);                 /* SF, LA, DC, NYC, KL: read with more care inside a sentence */
      if (/[^\x00-ɏ]/.test(a)) WIDE.push([a, i]); });       /* names written without spaces between words, such as 東京 */
  });
  function monthOf(c, m) {          /* m = 0..11 */
    const s = c.d.substr(m * 5, 5), hi = parseInt(s.slice(0, 2), 36) - 60;
    return { hi, lo: hi - parseInt(s[2], 36), rainDays: parseInt(s[3], 36), wind: parseInt(s[4], 36) };
  }

  /* ---- find a city ---- */
  const LEAD = new Set(['in', 'to', 'at', 'from', 'near', 'around', 'visit', 'visiting', 'for']);
  /* city names that are also first names or common words: inside a sentence they count only after a word such as "in" */
  const RISKY = new Set(['nice', 'charlotte', 'austin', 'victoria', 'regina', 'sydney', 'orlando', 'paris', 'phoenix', 'columbus', 'lima', 'reno', 'billings', 'providence', 'richmond', 'santiago', 'florence']);
  const AFTER = new Set(['weather', 'day', 'days', 'evening', 'night', 'morning', 'clothes', 'shoes', 'dress', 'suit', 'restaurant', 'place', 'places', 'hotel', 'bar', 'area', 'shop', 'store', 'sun', 'light', 'colour', 'colours', 'color', 'colors', 'company', 'style', 'things', 'outfit']);
  function lookup(q) {              /* a name the person typed alone: "SF", "san francisco, ca", "Paris, France" */
    const k = norm(q); if (!k) return null;
    if (INDEX.has(k)) return CITIES[INDEX.get(k)];
    const first = norm(String(q).split(',')[0]); if (first && INDEX.has(first)) return CITIES[INDEX.get(first)];
    const t = k.split(' '); for (let cut = 1; cut <= 2 && t.length - cut >= 1; cut++) { const s = t.slice(0, t.length - cut).join(' '); if (INDEX.has(s)) return CITIES[INDEX.get(s)]; }
    return null;
  }
  function find(text) {             /* a whole sentence: "I'm going to a baseball game in SF today" */
    const raw = String(text == null ? '' : text), all = norm(raw); if (INDEX.has(all)) return CITIES[INDEX.get(all)];
    const toks = all.split(' ').filter(Boolean); let best = null, score = 0;
    for (let n = Math.min(4, toks.length); n >= 1 && !best; n--) for (let i = 0; i + n <= toks.length; i++) {
      const k = toks.slice(i, i + n).join(' '); if (!INDEX.has(k)) continue;
      const led = i > 0 && LEAD.has(toks[i - 1]);
      if (n === 1 && RISKY.has(k) && !led && !(i === 0 && new RegExp('^\\s*' + k + '\\s*,', 'i').test(raw))) continue;   /* "Paris, France" is fine */
      if (n === 1 && RISKY.has(k) && led && AFTER.has(toks[i + 1] || '') && !new RegExp('(^|[^A-Za-z])' + k.charAt(0).toUpperCase() + k.slice(1) + '([^A-Za-z]|$)').test(raw)) continue;   /* "in nice weather" */
      if (n === 1 && SHORT.has(k)) {  /* a short name counts only in capitals ("SF") or after a word such as "in" ("in sf") */
        const caps = new RegExp('(^|[^A-Za-z])' + k.toUpperCase().split('').join('\\.?') + '\\.?([^A-Za-z]|$)').test(raw);
        if (!caps && !led) continue; }
      const sc = (led ? 100 : 0) + k.length; if (sc > score) { best = CITIES[INDEX.get(k)]; score = sc; }
    }
    if (!best) for (const w of WIDE) if (raw.includes(w[0])) return CITIES[w[1]];
    return best;
  }

  /* ---- the hours of the day ----
     Day: a sine curve from the low at sunrise to the high about 2.5 hours after midday (1 hour in a city with a strong sea wind).
     Night: the temperature falls fast after sunset and then more slowly, down to the low at the next sunrise
     (the simple model of Goudriaan and van Laar, 1994). Sunrise comes from the latitude and the month.
     The clock is taken to show 12:30 at midday. This is not exact for every country and season; the error is under 1 degree. */
  const NOON = 12.5, LAG = 2.5, LAG_SEA = 1, TAU = 4;
  function dayLength(lat, m) {
    const n = Math.round(15.2 + 30.44 * m), decl = 23.44 * Math.PI / 180 * Math.sin(2 * Math.PI * (284 + n) / 365);
    const x = cl(-Math.tan(lat * Math.PI / 180) * Math.tan(decl), -1, 1);
    return cl(2 * Math.acos(x) * 12 / Math.PI, 4, 20);
  }
  function tempAt(hi, lo, lat, m, hour, lag) {
    const D = dayLength(lat, m), P = Math.min(lag || LAG, D / 4), sr = NOON - D / 2, ss = NOON + D / 2, amp = hi - lo;   /* P: on very short days the high comes sooner after midday */
    let h = ((hour % 24) + 24) % 24;
    if (h >= sr && h <= ss) return lo + amp * Math.sin(Math.PI * (h - sr) / (D + 2 * P));
    if (h < sr) h += 24;
    const tss = lo + amp * Math.sin(Math.PI * D / (D + 2 * P)), nl = 24 - D, e = Math.exp(-nl / TAU);
    return (lo - tss * e + (tss - lo) * Math.exp(-(h - ss) / TAU)) / (1 - e);
  }
  /* The wind in the table is the mean of day and night. Over land the afternoon has more wind than the night. This factor is a rule of thumb. */
  const windAt = (mean, hour) => hour == null ? mean : mean * (1 + 0.25 * Math.cos(2 * Math.PI * (hour - 15) / 24));

  /* ---- words ---- */
  const RAIN = [[0.08, 'rare', ' is rare'], [0.22, 'unlikely', ' is not likely'], [0.42, 'possible', ' is possible'], [0.65, 'likely', ' is likely'], [2, 'most', ' on most days']];   /* share of the days of the month with rain or snow */
  const WIND = [[7, 'calm', 'Almost no wind'], [14, 'light', 'Light wind'], [21, 'some', 'Some wind'], [30, 'windy', 'Windy'], [1e9, 'strong', 'Very windy']];
  const wet = meanC => meanC <= 0 ? 'Snow' : meanC <= 3 ? 'Rain or snow' : 'Rain';
  const rainWord = (key, meanC, snow) => (snow ? 'Snow' : wet(meanC)) + RAIN.find(x => x[1] === key)[2];
  function rainOf(days, m, meanC) {
    const chance = cl(days / DIM[m], 0, 1), r = RAIN.find(x => chance < x[0]);
    return { key: r[1], word: rainWord(r[1], meanC), days, of: Math.round(DIM[m]), chance: Math.round(chance * 100) / 100, snow: meanC <= 3 };
  }
  function windOf(kmh) { const w = WIND.find(x => kmh < x[0]); return { key: w[1], word: w[2], kmh: Math.round(kmh), mph: Math.round(kmh / 1.609) }; }
  /* How cold the air feels in wind. The standard wind-chill formula of Canada and the USA. It is defined for 10 degrees C and colder. */
  function feels(tC, kmh) { if (tC > 10 || kmh < 4.8) return tC; const v = Math.pow(kmh, 0.16); return Math.min(tC, 13.12 + 0.6215 * tC - 11.37 * v + 0.3965 * tC * v); }
  function hourWord(h) {
    let t = Math.round((((h % 24) + 24) % 24) * 60); if (t >= 1440) t = 0; const H = Math.floor(t / 60), M = t % 60;
    if (!M) return H === 0 ? 'midnight' : H === 12 ? 'noon' : H < 12 ? H + ' am' : (H - 12) + ' pm';
    return ((H + 11) % 12 + 1) + ':' + String(M).padStart(2, '0') + (H < 12 ? ' am' : ' pm');
  }
  const deg = (c, unit) => unit === 'F' ? Math.round(c2f(c)) + '°F' : Math.round(c) + '°C';

  function finish(w) {              /* the fields that follow from the others, and the one-line text */
    const u = w.unit === 'F' ? 'F' : 'C';
    ['temp', 'high', 'low', 'feels'].forEach(k => { if (w[k + 'C'] != null) { w[k + 'C'] = Math.round(w[k + 'C'] * 10) / 10; w[k + 'F'] = Math.round(c2f(w[k + 'C'])); } });
    const parts = [];
    if (w.tempC != null) parts.push('about ' + deg(w.tempC, u) + (w.hour != null ? ' at ' + hourWord(w.hour) : '') + (w.feelsC != null && w.tempC - w.feelsC >= 1.5 ? ', and it feels like ' + deg(w.feelsC, u) + ' in the wind' : '') + '.');
    if (w.highC != null && w.lowC != null && !(w.changed && w.changed.includes('temp'))) parts.push('High ' + deg(w.highC, u) + ', low ' + deg(w.lowC, u) + '.');
    if (w.rain) parts.push(w.rain.word + '.');
    if (w.wind) parts.push(w.wind.word + '.');
    w.line = w.label + ': ' + parts.join(' ');
    return w;
  }

  /* ---- level (b): usual weather ----
     city: a name, a sentence, or a city that find() returned. month: 1..12 or a Date (no month = this month). hour: 0..23 on the clock of that city, or nothing for the whole day. */
  const rowOf = city => city && city.d ? city : find(city), lagOf = c => c.src[3] === 'm' ? LAG_SEA : LAG;
  const monthIx = month => month == null ? new Date().getMonth() : month instanceof Date ? month.getMonth() : cl(Math.round(+month || 1), 1, 12) - 1;
  function usual(city, month, hour, opts) {
    const c = rowOf(city); if (!c) return null;
    const m = monthIx(month), o = opts || {}, v = monthOf(c, m), hasHour = hour != null && hour !== '' && isFinite(+hour), h = hasHour ? +hour : null;
    const tempC = hasHour ? tempAt(v.hi, v.lo, c.lat, m, h, lagOf(c)) : null, wk = windAt(v.wind, h);
    const t = c.src[0], est = k => c.src[k] === 'r' ? 'estimate' : c.src[k] === 'p' || c.src[k] === 'o' ? 'model' : 'measured';
    return finish({
      kind: 'usual', label: 'Usual for ' + c.name + ' in ' + MONTHS[m], unit: o.unit === 'F' ? 'F' : 'C',
      city: c.name, country: c.country, month: m + 1, monthName: MONTHS[m], hour: h,
      tempC, highC: v.hi, lowC: v.lo, feelsC: hasHour ? feels(tempC, wk) : null,
      rain: rainOf(v.rainDays, m, (v.hi + v.lo) / 2), wind: windOf(wk),
      basis: { temp: est(0), rain: est(1), wind: est(2), note: (SOURCE[t] || '') + (t !== 'r' && c.src[1] === 'r' ? ' The rain word is an estimate.' : '') + (t !== 'r' && c.src[2] === 'r' ? ' The wind word is an estimate.' : '') } });
  }
  /* an event that lasts some hours: the coldest and the warmest moment between two hours (the end may be after midnight) */
  function span(city, month, from, to, opts) {
    const c = rowOf(city); if (!c) return null;
    const m = monthIx(month), v = monthOf(c, m), a = usual(c, m + 1, from, opts); let end = +to; if (end < +from) end += 24;
    let min = 1e9, max = -1e9, minFeel = 1e9, wmax = 0;
    for (let h = +from; h <= end + 1e-6; h += 0.5) { const t = tempAt(v.hi, v.lo, c.lat, m, h, lagOf(c)), w = windAt(v.wind, h); min = Math.min(min, t); max = Math.max(max, t); minFeel = Math.min(minFeel, feels(t, w)); wmax = Math.max(wmax, w); }
    const b = usual(c, m + 1, end % 24, opts), wind = windOf(wmax);
    return { kind: 'usual', label: a.label, unit: a.unit, city: a.city, country: a.country, month: a.month, monthName: a.monthName, from: +from, to: +to, start: a, end: b,
      minC: Math.round(min), maxC: Math.round(max), minF: Math.round(c2f(min)), maxF: Math.round(c2f(max)), coldestFeelsC: Math.round(minFeel), rain: a.rain, wind, basis: a.basis,
      line: a.label + ': about ' + deg(a.tempC, a.unit) + ' at ' + hourWord(+from) + ' and ' + deg(b.tempC, a.unit) + ' at ' + hourWord(end) + '. ' + a.rain.word + '. ' + wind.word + '.' };
  }

  /* ---- level (c): the person corrects it ----
     patch: { tempC | tempF, rain: 'rare'|'unlikely'|'possible'|'likely'|'most', wind: 'calm'|'light'|'some'|'windy'|'strong' }.
     The result says which parts the person changed. Its label does not say "Usual" any more. */
  function correct(w, patch) {
    const p = patch || {}, n = Object.assign({}, w, { rain: w.rain ? Object.assign({}, w.rain) : null, wind: w.wind ? Object.assign({}, w.wind) : null, basis: Object.assign({}, w.basis) });
    const changed = (w.changed || []).slice(), mark = k => { if (!changed.includes(k)) changed.push(k); n.basis[k] = 'you'; };
    const tC = p.tempC != null ? +p.tempC : p.tempF != null ? f2c(+p.tempF) : null;
    if (tC != null && isFinite(tC)) { const d = n.tempC != null ? tC - n.tempC : 0; n.tempC = tC; if (n.highC != null && n.lowC != null) { n.highC = Math.max(n.highC + d, tC); n.lowC = Math.min(n.lowC + d, tC); } mark('temp'); }
    const mean = n.tempC != null ? n.tempC : n.highC != null && n.lowC != null ? (n.highC + n.lowC) / 2 : 10;
    if (p.rain && RAIN.some(x => x[1] === p.rain)) { n.rain = { key: p.rain, word: rainWord(p.rain, mean, p.snow), snow: !!p.snow || mean <= 3 }; mark('rain'); }
    else if (n.rain && changed.includes('temp') && !changed.includes('rain')) { n.rain.word = rainWord(n.rain.key, mean); n.rain.snow = mean <= 3; }
    if (p.wind) { const x = WIND.find(y => y[1] === p.wind); if (x) { const kmh = { calm: 3, light: 10, some: 17, windy: 25, strong: 38 }[x[1]]; n.wind = { key: x[1], word: x[2], kmh, mph: Math.round(kmh / 1.609) }; mark('wind'); } }
    if (n.tempC != null) n.feelsC = feels(n.tempC, n.wind ? n.wind.kmh : 0);
    n.kind = 'yours'; n.changed = changed; n.label = 'You said, for ' + (w.city || 'this place');
    return finish(n);
  }
  /* The person types a few words: "colder, about 12", "it rains", "55 F and windy", "no wind". Returns a patch for correct(), or null. */
  function readCorrection(text, w) {
    const s = ' ' + String(text || '').toLowerCase() + ' ', p = {};
    const num = s.match(/(-?\d{1,3}(?:[.,]\d)?)\s*(?:°|degrees?|deg)?\s*(c|f|celsius|fahrenheit)?(?![a-z0-9])/);
    if (num) { const v = parseFloat(num[1].replace(',', '.')), f = num[2] ? num[2][0] === 'f' : (w && w.unit === 'F') || v > 45; p[f ? 'tempF' : 'tempC'] = v; }
    else if (w && w.tempC != null) { const step = /\b(much|a lot|far)\b/.test(s) ? 8 : 4;
      if (/\b(colder|cooler|freezing|chilly)\b/.test(s)) p.tempC = w.tempC - step; else if (/\b(warmer|hotter)\b/.test(s)) p.tempC = w.tempC + step; }
    if (/\b(no rain|not rain|dry|sunny|clear sky|clear skies)\b/.test(s)) p.rain = 'rare';
    else if (/\b(snow|snowing|snows)\b/.test(s)) { p.rain = 'most'; p.snow = true; }
    else if (/\b(rain|rains|raining|rainy|wet|showers?|drizzle|storm|stormy|pouring)\b/.test(s)) p.rain = /\b(may|might|maybe|could|chance|possible)\b/.test(s) ? 'possible' : 'most';
    if (/\b(no wind|not windy|calm|still air)\b/.test(s)) p.wind = 'calm';
    else if (/\b(very windy|strong wind|gale|storm|stormy)\b/.test(s)) p.wind = 'strong';
    else if (/\b(windy|wind|gusty|breezy|breeze)\b/.test(s)) p.wind = /\b(breezy|breeze|light)\b/.test(s) ? 'some' : 'windy';
    return Object.keys(p).length ? p : null;
  }

  /* ---- level (a): numbers from a weather connector, put into the same shape ----
     x: { source, city, hour, tempC | tempF, feelsC | feelsF, highC, lowC, rainChance (0..1 or 0..100), windKmh | windMph }.
     The label names the source. It never says "Usual". */
  function live(x, opts) {
    const o = opts || {}, tC = x.tempC != null ? +x.tempC : x.tempF != null ? f2c(+x.tempF) : null;
    const kmh = x.windKmh != null ? +x.windKmh : x.windMph != null ? +x.windMph * 1.609 : null;
    let ch = x.rainChance != null ? +x.rainChance : null; if (ch != null && ch > 1) ch /= 100;
    const mean = tC != null ? tC : x.highC != null && x.lowC != null ? (x.highC + x.lowC) / 2 : 10;
    const w = { kind: 'live', label: (x.source || 'Weather service') + ', for ' + (x.city || 'this place') + (x.day ? ' ' + x.day : ''), unit: o.unit === 'F' ? 'F' : 'C',
      city: x.city || '', hour: x.hour != null ? +x.hour : null, tempC: tC, highC: x.highC != null ? +x.highC : null, lowC: x.lowC != null ? +x.lowC : null,
      feelsC: x.feelsC != null ? +x.feelsC : x.feelsF != null ? f2c(+x.feelsF) : tC != null && kmh != null ? feels(tC, kmh) : null,
      rain: null, wind: kmh != null ? windOf(kmh) : null, basis: { temp: 'live', rain: 'live', wind: 'live', note: '' } };
    if (ch != null) { const r = RAIN.find(y => cl(ch, 0, 1) < y[0]); w.rain = { key: r[1], word: rainWord(r[1], mean), chance: Math.round(ch * 100) / 100, snow: mean <= 3 }; }
    return finish(w);
  }

  /* ---- read the place, the month and the hour from one sentence ("a baseball game in SF tonight") ---- */
  function read(text, now) {
    const s = ' ' + String(text || '').toLowerCase() + ' ', d = now instanceof Date ? now : new Date(), city = find(text);
    let month = d.getMonth() + 1, hour = null;
    MONTHS.forEach((n, i) => { if (new RegExp('\\b(in|this|next|during|early|late|mid)\\s+' + n.toLowerCase() + '\\b').test(s)) month = i + 1; });
    const t = s.match(/\b(?:at|around|by|from)\s+(\d{1,2})(?::(\d\d))?\s*(am|pm|a\.m\.|p\.m\.)?(?![\d°])/) || s.match(/\b(\d{1,2})(?::(\d\d))?\s*(am|pm|a\.m\.|p\.m\.)/);
    if (t) { let h = +t[1]; const ap = (t[3] || '').replace(/\./g, ''); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
      if (!ap && h >= 1 && h <= 8 && !/\b(morning|breakfast)\b/.test(s)) h += 12;      /* "at 7" with no am or pm: most events are in the evening */
      if (h <= 23) hour = h + (t[2] ? +t[2] / 60 : 0); }
    else if (/\b(tonight|this evening|evening|dinner|night)\b/.test(s)) hour = 20;
    else if (/\b(morning|breakfast|sunrise)\b/.test(s)) hour = 9;
    else if (/\b(noon|lunch|midday)\b/.test(s)) hour = 13;
    else if (/\b(afternoon)\b/.test(s)) hour = 15;
    return { city, month, hour };
  }

  const WX = { find, lookup, usual, span, correct, readCorrection, live, read, tempAt, dayLength, feels, MONTHS,
    cities: () => CITIES.map(c => ({ name: c.name, country: c.country, lat: c.lat, lon: c.lon, src: c.src, measured: c.src[0] !== 'r', lag: lagOf(c) })), size: CITIES.length };
  if (typeof module !== 'undefined' && module.exports) module.exports = WX; else root.WX = WX;
})(typeof window !== 'undefined' ? window : globalThis);

