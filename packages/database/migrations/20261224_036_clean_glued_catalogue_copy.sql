-- 20261224_036_clean_glued_catalogue_copy.sql
--
-- Whitespace-only copy repair on the master catalogue: the auto-summarised
-- `PRD-0xx` rows were written with words run together and commas left unspaced,
-- so the storefront rendered e.g.
--     "Square andrectangular structuralsteelhollowsections for sheds,
--      trusses,andmodernarchitecture."
-- and titles such as "MSPlates & Chequered Plates" / "TMTBars & Reinforcement
-- Steel". Buyers read these on /products, and it reads as machine noise.
--
-- WHAT THIS TOUCHES
-- -----------------
--   * 15 `name` values  (the 15 titles that carried a glued token)
--   * 50 `description` values (every `PRD-0xx` row - the whole auto-summarised set)
--
-- WHAT THIS DOES *NOT* DO
-- -----------------------
--   * NO row is inserted, archived or deleted. `products` stays at 87.
--   * No slug changes, so no redirect is needed for this migration.
--   * No price, stock, brand, image, category or verification column is touched.
--   * No word is added, removed or reordered, with ONE declared exception:
--     PRD-038 read "... eliminating fastene leaks ..." - a truncated word - and
--     becomes "fastener". Every other statement differs from the old value *only*
--     by the position of whitespace (verified: stripping all whitespace from old
--     and new gives an identical string).
--
-- All statements are idempotent: re-running sets the same values.

BEGIN;

-- ----------------------------------------------------------------
-- 1. Product titles (15)
-- ----------------------------------------------------------------
-- PRD-003
--   before: Galvanized Coils (GICoils)
UPDATE public.products SET name = $copy$Galvanized Coils (GI Coils)$copy$ WHERE sku = 'PRD-003';

-- PRD-010
--   before: MSPlates & Chequered Plates
UPDATE public.products SET name = $copy$MS Plates & Chequered Plates$copy$ WHERE sku = 'PRD-010';

-- PRD-016
--   before: PUF / PIRInsulated Sandwich Panels
UPDATE public.products SET name = $copy$PUF / PIR Insulated Sandwich Panels$copy$ WHERE sku = 'PRD-016';

-- PRD-018
--   before: PPGLRidge & Donga
UPDATE public.products SET name = $copy$PPGL Ridge & Donga$copy$ WHERE sku = 'PRD-018';

-- PRD-019
--   before: Flashing,Gutters,Closures & Insulation
UPDATE public.products SET name = $copy$Flashing, Gutters, Closures & Insulation$copy$ WHERE sku = 'PRD-019';

-- PRD-022
--   before: Hardware Fasteners (J-Bolts,Hook Bolts,Nails)
UPDATE public.products SET name = $copy$Hardware Fasteners (J-Bolts, Hook Bolts, Nails)$copy$ WHERE sku = 'PRD-022';

-- PRD-025
--   before: TMTBars & Reinforcement Steel
UPDATE public.products SET name = $copy$TMT Bars & Reinforcement Steel$copy$ WHERE sku = 'PRD-025';

-- PRD-026
--   before: TMTRings / Stirrups
UPDATE public.products SET name = $copy$TMT Rings / Stirrups$copy$ WHERE sku = 'PRD-026';

-- PRD-028
--   before: MSPipes & GIPipes
UPDATE public.products SET name = $copy$MS Pipes & GI Pipes$copy$ WHERE sku = 'PRD-028';

-- PRD-033
--   before: MSFlats & Round Bars
UPDATE public.products SET name = $copy$MS Flats & Round Bars$copy$ WHERE sku = 'PRD-033';

-- PRD-035
--   before: Galvanized / MSZ & CPurlins
UPDATE public.products SET name = $copy$Galvanized / MS Z & C Purlins$copy$ WHERE sku = 'PRD-035';

-- PRD-039
--   before: Industrial Louvres,Ridge Vents & Roof Monitors
UPDATE public.products SET name = $copy$Industrial Louvres, Ridge Vents & Roof Monitors$copy$ WHERE sku = 'PRD-039';

-- PRD-043
--   before: TMTRebar Couplers (12–40mm)
UPDATE public.products SET name = $copy$TMT Rebar Couplers (12–40mm)$copy$ WHERE sku = 'PRD-043';

-- PRD-046
--   before: Shuttering Plates,Tie Rods & Forged Clamps
UPDATE public.products SET name = $copy$Shuttering Plates, Tie Rods & Forged Clamps$copy$ WHERE sku = 'PRD-046';

-- PRD-048
--   before: GI & PVCChain-Link Fencing
UPDATE public.products SET name = $copy$GI & PVC Chain-Link Fencing$copy$ WHERE sku = 'PRD-048';

-- ----------------------------------------------------------------
-- 2. Descriptions (50)
-- ----------------------------------------------------------------
-- PRD-001
--   before: Zinc-coatedcorrugatedroofingsheets for industrialsheds, warehouses,andresidentialroofing.
UPDATE public.products SET description = $copy$Zinc-coated corrugated roofing sheets for industrial sheds, warehouses, and residential roofing.$copy$ WHERE sku = 'PRD-001';

-- PRD-002
--   before: Flat galvanizedsteelsheets usedin HVACducting,fabrication,panel ,andgeneralindustrialwork.
UPDATE public.products SET description = $copy$Flat galvanized steel sheets used in HVAC ducting, fabrication, panel, and general industrial work.$copy$ WHERE sku = 'PRD-002';

-- PRD-003
--   before: Heavygalvanizedsteelcoils usedfor roll-forming,slitting,andcut-to- lengthsheet production.
UPDATE public.products SET description = $copy$Heavy galvanized steel coils used for roll-forming, slitting, and cut-to-length sheet production.$copy$ WHERE sku = 'PRD-003';

-- PRD-004
--   before: Colour-coatedandbare Galvalume coils for high-durabilityroofing, cladding,and PEBfabrication.
UPDATE public.products SET description = $copy$Colour-coated and bare Galvalume coils for high-durability roofing, cladding, and PEB fabrication.$copy$ WHERE sku = 'PRD-004';

-- PRD-005
--   before: Patternedandminiprintedgalvanizedcoils for specializedfabrication anddecorative roofing.
UPDATE public.products SET description = $copy$Patterned and mini printed galvanized coils for specialized fabrication and decorative roofing.$copy$ WHERE sku = 'PRD-005';

-- PRD-006
--   before: Compact galvanizedsteelcoils tailoredfor smallfabricators and customroll-formingunits.
UPDATE public.products SET description = $copy$Compact galvanized steel coils tailored for small fabricators and custom roll-forming units.$copy$ WHERE sku = 'PRD-006';

-- PRD-007
--   before: Trapezoidalcolour-coatedroofingsheets for warehouses,factories, andcommercialsheds.
UPDATE public.products SET description = $copy$Trapezoidal colour-coated roofing sheets for warehouses, factories, and commercial sheds.$copy$ WHERE sku = 'PRD-007';

-- PRD-008
--   before: Cold-rolledplainsheets andcoils offeringsmoothsurface finishfor precisionfabricationandappliances.
UPDATE public.products SET description = $copy$Cold-rolled plain sheets and coils offering smooth surface finish for precision fabrication and appliances.$copy$ WHERE sku = 'PRD-008';

-- PRD-009
--   before: Hot-rolledsheets andcoils usedinstructuralfabrication,pipe manufacturing,andheavyengineering.
UPDATE public.products SET description = $copy$Hot-rolled sheets and coils used in structural fabrication, pipe manufacturing, and heavy engineering.$copy$ WHERE sku = 'PRD-009';

-- PRD-010
--   before: Heavymildsteelplates andanti-slipchequeredplates for industrial flooring,bridges,andmachinery.
UPDATE public.products SET description = $copy$Heavy mild steel plates and anti-slip chequered plates for industrial flooring, bridges, and machinery.$copy$ WHERE sku = 'PRD-010';

-- PRD-011
--   before: Corrosion-resistant stainless steelsheets andcoils for food, chemical,andarchitecturalapplications.
UPDATE public.products SET description = $copy$Corrosion-resistant stainless steel sheets and coils for food, chemical, and architectural applications.$copy$ WHERE sku = 'PRD-011';

-- PRD-012
--   before: Lightweight corrosion-resistant aluminiumsheets andcoils for cladding,insulationjacketing,andtransport.
UPDATE public.products SET description = $copy$Lightweight corrosion-resistant aluminium sheets and coils for cladding, insulation jacketing, and transport.$copy$ WHERE sku = 'PRD-012';

-- PRD-013
--   before: Translucent fiberglass roofingsheets enablingnaturaldaylighting andpower savings inindustrialsheds.
UPDATE public.products SET description = $copy$Translucent fiberglass roofing sheets enabling natural daylighting and power savings in industrial sheds.$copy$ WHERE sku = 'PRD-013';

-- PRD-014
--   before: High-impact multiwallandsolidpolycarbonate sheets for skylights, walkways,andarchitecturalglazing.
UPDATE public.products SET description = $copy$High-impact multiwall and solid polycarbonate sheets for skylights, walkways, and architectural glazing.$copy$ WHERE sku = 'PRD-014';

-- PRD-015
--   before: Printedandcommercialplastic sheets for light partitioningand temporaryroofing.
UPDATE public.products SET description = $copy$Printed and commercial plastic sheets for light partitioning and temporary roofing.$copy$ WHERE sku = 'PRD-015';

-- PRD-016
--   before: Heat-resistant insulatedsandwichpanels for coldstorage, cleanrooms,andmodern PEBbuildings.
UPDATE public.products SET description = $copy$Heat-resistant insulated sandwich panels for cold storage, cleanrooms, and modern PEB buildings.$copy$ WHERE sku = 'PRD-016';

-- PRD-017
--   before: Plaingalvanizedroof ridge caps andrainwater gutters (donga) for leak-proof shedfinishing.
UPDATE public.products SET description = $copy$Plain galvanized roof ridge caps and rainwater gutters (donga) for leak-proof shed finishing.$copy$ WHERE sku = 'PRD-017';

-- PRD-018
--   before: Colour-matchedpre-paintedridge caps andgutters designedfor trapezoidal PPGLroofingsystems.
UPDATE public.products SET description = $copy$Colour-matched pre-painted ridge caps and gutters designed for trapezoidal PPGL roofing systems.$copy$ WHERE sku = 'PRD-018';

-- PRD-019
--   before: Custom-rolledroof flashings,drainage gutters,foamclosures,and under-deck roof insulation.
UPDATE public.products SET description = $copy$Custom-rolled roof flashings, drainage gutters, foam closures, and under-deck roof insulation.$copy$ WHERE sku = 'PRD-019';

-- PRD-020
--   before: Zero-electricitywind-drivenroof exhaust fans for continuous warehouse andfactoryair circulation.
UPDATE public.products SET description = $copy$Zero-electricity wind-driven roof exhaust fans for continuous warehouse and factory air circulation.$copy$ WHERE sku = 'PRD-020';

-- PRD-021
--   before: High-tensile Tek-point #3self-drillingscrews withvulcanized EPDM washers for leak-proof sheet fixing.
UPDATE public.products SET description = $copy$High-tensile Tek-point #3 self-drilling screws with vulcanized EPDM washers for leak-proof sheet fixing.$copy$ WHERE sku = 'PRD-021';

-- PRD-022
--   before: Bulk wire nails,J-bolts,hook bolts,foundationbolts,andreplacement EPDMwashers.
UPDATE public.products SET description = $copy$Bulk wire nails, J-bolts, hook bolts, foundation bolts, and replacement EPDM washers.$copy$ WHERE sku = 'PRD-022';

-- PRD-023
--   before: Decorative laser andcustommetaljhaler designs for commercialand residentialarchitecturaltrim.
UPDATE public.products SET description = $copy$Decorative laser and custom metal jhaler designs for commercial and residential architectural trim.$copy$ WHERE sku = 'PRD-023';

-- PRD-024
--   before: Architectural CNCandsheet-cuttingmetaldesigns for maingates andboundaryfacades.
UPDATE public.products SET description = $copy$Architectural CNC and sheet-cutting metal designs for main gates and boundary facades.$copy$ WHERE sku = 'PRD-024';

-- PRD-025
--   before: Earthquake-resistant ribbedreinforcement bars (12mstandard length) for RCCbuildings andinfrastructure.
UPDATE public.products SET description = $copy$Earthquake-resistant ribbed reinforcement bars (12m standard length) for RCC buildings and infrastructure.$copy$ WHERE sku = 'PRD-025';

-- PRD-026
--   before: Ready-to-use machine-bent constructionrings andstirrups saving site labour andwastage.
UPDATE public.products SET description = $copy$Ready-to-use machine-bent construction rings and stirrups saving site labour and wastage.$copy$ WHERE sku = 'PRD-026';

-- PRD-027
--   before: Galvanizedsoft wire,bindingwire,andindustrialwire rods for constructiontyinganddrawing.
UPDATE public.products SET description = $copy$Galvanized soft wire, binding wire, and industrial wire rods for construction tying and drawing.$copy$ WHERE sku = 'PRD-027';

-- PRD-028
--   before: Round ERW / HFWblack andgalvanizedpipes for water supply,fire fighting,agriculture,andline piping.
UPDATE public.products SET description = $copy$Round ERW / HFW black and galvanized pipes for water supply, fire fighting, agriculture, and line piping.$copy$ WHERE sku = 'PRD-028';

-- PRD-029
--   before: Square andrectangular structuralsteelhollowsections for sheds, trusses,andmodernarchitecture.
UPDATE public.products SET description = $copy$Square and rectangular structural steel hollow sections for sheds, trusses, and modern architecture.$copy$ WHERE sku = 'PRD-029';

-- PRD-030
--   before: Heavyload-bearingsteel I-beams for industrialsheds,mezzanines, bridges,andmulti-storyframes.
UPDATE public.products SET description = $copy$Heavy load-bearing steel I-beams for industrial sheds, mezzanines, bridges, and multi-story frames.$copy$ WHERE sku = 'PRD-030';

-- PRD-031
--   before: Standard MSstructural C-channels for PEBframing,purlins,truck bodies,andheavyfabrication.
UPDATE public.products SET description = $copy$Standard MS structural C-channels for PEB framing, purlins, truck bodies, and heavy fabrication.$copy$ WHERE sku = 'PRD-031';

-- PRD-032
--   before: Mildsteelequalandunequalangles for transmissiontowers,roof trusses,andgeneralfabrication.
UPDATE public.products SET description = $copy$Mild steel equal and unequal angles for transmission towers, roof trusses, and general fabrication.$copy$ WHERE sku = 'PRD-032';

-- PRD-033
--   before: Solidmildsteelflat bars androundbars for grills,gates,earthing,and engineeringcomponents.
UPDATE public.products SET description = $copy$Solid mild steel flat bars and round bars for grills, gates, earthing, and engineering components.$copy$ WHERE sku = 'PRD-033';

-- PRD-034
--   before: Primarymetallurgicalrawmaterials for secondarysteelre-rollingmills andindustrialfoundries.
UPDATE public.products SET description = $copy$Primary metallurgical raw materials for secondary steel re-rolling mills and industrial foundries.$copy$ WHERE sku = 'PRD-034';

-- PRD-035
--   before: Cold-formedsecondaryframingpurlins andgirts for PEBwarehouses andindustrialsheds.
UPDATE public.products SET description = $copy$Cold-formed secondary framing purlins and girts for PEB warehouses and industrial sheds.$copy$ WHERE sku = 'PRD-035';

-- PRD-036
--   before: Structuralgalvanizedfloor deckingsheets for PEBmezzanine floors andmulti-storysteelbuildings.
UPDATE public.products SET description = $copy$Structural galvanized floor decking sheets for PEB mezzanine floors and multi-story steel buildings.$copy$ WHERE sku = 'PRD-036';

-- PRD-037
--   before: Precisioncold-formedlight gauge steelframingfor rapidmodular offices,labour quarters,andvillas.
UPDATE public.products SET description = $copy$Precision cold-formed light gauge steel framing for rapid modular offices, labour quarters, and villas.$copy$ WHERE sku = 'PRD-037';

-- PRD-038
--   before: Screwless concealed-clipstandingseamroofingeliminatingfastene leaks onlarge warehouse spans.
UPDATE public.products SET description = $copy$Screwless concealed-clip standing seam roofing eliminating fastener leaks on large warehouse spans.$copy$ WHERE sku = 'PRD-038';

-- PRD-039
--   before: Naturalventilationanddaylightingassemblies engineeredfor large PEBfactories andlogistics hubs.
UPDATE public.products SET description = $copy$Natural ventilation and daylighting assemblies engineered for large PEB factories and logistics hubs.$copy$ WHERE sku = 'PRD-039';

-- PRD-040
--   before: Corrosion-resistant mountingrails andground / rooftopstructures for commercialandutilitysolar.
UPDATE public.products SET description = $copy$Corrosion-resistant mounting rails and ground / rooftop structures for commercial and utility solar.$copy$ WHERE sku = 'PRD-040';

-- PRD-041
--   before: Precisionstructuraltracker tubes engineeredfor single-axis utility solar power installations.
UPDATE public.products SET description = $copy$Precision structural tracker tubes engineered for single-axis utility solar power installations.$copy$ WHERE sku = 'PRD-041';

-- PRD-042
--   before: Hot-dipgalvanizedsteelhighwayguardrails andposts for expressways,bridges,andflyovers.
UPDATE public.products SET description = $copy$Hot-dip galvanized steel highway guardrails and posts for expressways, bridges, and flyovers.$copy$ WHERE sku = 'PRD-042';

-- PRD-043
--   before: Mechanicalsplicingsleeves replacinglapjoints for 12–40mm TMT bars inhigh-rise,bridge,andmetro RCC.
UPDATE public.products SET description = $copy$Mechanical splicing sleeves replacing lap joints for 12–40mm TMT bars in high-rise, bridge, and metro RCC.$copy$ WHERE sku = 'PRD-043';

-- PRD-044
--   before: Modular heavy-dutysteelscaffoldingsystems for safe vertical access andslabsupport onproject sites.
UPDATE public.products SET description = $copy$Modular heavy-duty steel scaffolding systems for safe vertical access and slab support on project sites.$copy$ WHERE sku = 'PRD-044';

-- PRD-045
--   before: Adjustable steelshutteringspans andtelescopic shoringprops for concrete slabcasting.
UPDATE public.products SET description = $copy$Adjustable steel shuttering spans and telescopic shoring props for concrete slab casting.$copy$ WHERE sku = 'PRD-045';

-- PRD-046
--   before: Formwork plates,tie rods,anchor nuts,anddrop-forged / pressed scaffoldingcouplers.
UPDATE public.products SET description = $copy$Formwork plates, tie rods, anchor nuts, and drop-forged / pressed scaffolding couplers.$copy$ WHERE sku = 'PRD-046';

-- PRD-047
--   before: Rigidsquare-weldedwire meshpanels for factoryperimeters, warehousingpartitions,andsecurity.
UPDATE public.products SET description = $copy$Rigid square-welded wire mesh panels for factory perimeters, warehousing partitions, and security.$copy$ WHERE sku = 'PRD-047';

-- PRD-048
--   before: Durable wovendiamond-meshfencingrolls for industrialplots,solar parks,andboundarydemarcation.
UPDATE public.products SET description = $copy$Durable woven diamond-mesh fencing rolls for industrial plots, solar parks, and boundary demarcation.$copy$ WHERE sku = 'PRD-048';

-- PRD-049
--   before: High-securityperimeter razor wire coils andgalvanizedbarbedwire for industrialanddefence sites.
UPDATE public.products SET description = $copy$High-security perimeter razor wire coils and galvanized barbed wire for industrial and defence sites.$copy$ WHERE sku = 'PRD-049';

-- PRD-050
--   before: Double-twistedhexagonalwire meshcages for retainingwalls, highwayslope protection,andriverbanks.
UPDATE public.products SET description = $copy$Double-twisted hexagonal wire mesh cages for retaining walls, highway slope protection, and river banks.$copy$ WHERE sku = 'PRD-050';

COMMIT;
