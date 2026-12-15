import type { Assignee, Branding, Client, InspectionType, Project } from "./types";

export const INSPECTORS = ["Aoife Kernan", "Malik Okonkwo", "Soren Berg"];

export const DEFAULT_MANAGER = "Ruth Hale";

export const CLIENTS: Client[] = [
  { id: "client-pellam", name: "Pellam Process Modules", createdAt: "2026-01-06T09:00:00.000Z" },
  { id: "client-cinderwell", name: "Cinderwell Mining", createdAt: "2026-02-02T09:00:00.000Z" },
];

export const ASSIGNEES: Assignee[] = [
  {
    id: "asg-niall",
    name: "Niall Byrne",
    company: "Pellam Process Modules",
    role: "Site engineer",
    email: "niall.byrne@pellam.example",
    phone: "+353 1 555 0141",
  },
  {
    id: "asg-idris",
    name: "Idris Adeyemi",
    company: "Harth Fabrication",
    role: "Welding supervisor",
    email: "idris.adeyemi@harth.example",
    phone: "+353 1 555 0188",
  },
  {
    id: "asg-maeve",
    name: "Maeve Collins",
    company: "Cinderwell Mining",
    role: "QA lead",
    email: "maeve.collins@cinderwell.example",
    phone: "+353 1 555 0194",
  },
];

export const DEFAULT_BRANDING: Branding = {
  companyName: "Harth Fabrication",
  address: "Bay 3, Wharf Road",
  inspectorName: "Aoife Kernan",
  signature: null,
  design: "classic",
  logo: null,
  locationWord: "Yard",
};

export const PROJECTS: Project[] = [
  {
    id: "hy220",
    code: "HY-220",
    name: "Harth Module HY-220",
    clientId: "client-pellam",
    client: "Pellam Process Modules",
    locationType: "Yard",
    locationName: "Yard record - Harth Module",
    location: "Harth Fabrication Yard, Bay 3, Wharf Road",
    contract: "HY-220-FAB-04",
    sector: "Process module",
    scope: "Pipe rack and process skid. Structural steel and small-bore piping.",
    createdAt: "2026-03-02T09:00:00.000Z",
    pinned: true,
  },
  {
    id: "lg07",
    code: "LG-07",
    name: "Lowbar Decline Gallery",
    clientId: "client-cinderwell",
    client: "Cinderwell Mining",
    locationType: "Workshop",
    locationName: "Workshop record - Lowbar",
    location: "Lowbar Surface Workshop, Bay 2",
    contract: "LG-07-STEEL",
    sector: "Mining steelwork",
    scope: "Conveyor gallery steelwork and decline sets.",
    createdAt: "2026-06-18T09:00:00.000Z",
    pinned: false,
  },
];

const weld: InspectionType = {
  id: "weld-visual",
  name: "Weld visual inspection",
  shortName: "Weld visual",
  summary: "Completed welds, checked against the drawing and the visual quality level.",
  standard: "ISO 5817 quality level C / AWS D1.1 visual",
  referenceLabel: "Joint number",
  referencePlaceholder: "WJ-220-18",
  areaPlaceholder: "Bay 3, spool SP-220-11",
  documentLabel: "Drawing / WPS",
  documentPlaceholder: "HY-220-ISO-018 Rev B / WPS-SMAW-06",
  items: [
    {
      id: "wvi-01",
      code: "WVI-01",
      title: "Joint identity and WPS",
      guidance: "The weld map, joint number and WPS match the approved drawing.",
      defaultSeverity: "Major",
    },
    {
      id: "wvi-02",
      code: "WVI-02",
      title: "Welder qualification",
      guidance: "The welder identity is recorded and the qualification covers this process and position.",
      defaultSeverity: "Major",
    },
    {
      id: "wvi-03",
      code: "WVI-03",
      title: "Weld profile",
      guidance: "The profile is regular. Reinforcement and the toe blend meet the quality level.",
      defaultSeverity: "Major",
    },
    {
      id: "wvi-04",
      code: "WVI-04",
      title: "Undercut",
      guidance: "Undercut length and depth are within ISO 5817 Level C and AWS D1.1 visual limits.",
      defaultSeverity: "Major",
    },
    {
      id: "wvi-05",
      code: "WVI-05",
      title: "Surface defects",
      guidance: "Accessible surfaces show no cracks, lack of fusion, overlap or unacceptable porosity.",
      defaultSeverity: "Critical",
    },
    {
      id: "wvi-06",
      code: "WVI-06",
      title: "Starts, stops and crater",
      guidance: "Starts, stops and the crater are filled and free of cracks.",
      defaultSeverity: "Major",
    },
    {
      id: "wvi-07",
      code: "WVI-07",
      title: "Weld size",
      guidance: "Leg length and throat meet the drawing. A gauge was used where size is specified.",
      defaultSeverity: "Major",
    },
    {
      id: "wvi-08",
      code: "WVI-08",
      title: "Slag, spatter and arc strikes",
      guidance: "Slag and spatter are removed. Arc strikes on the parent metal are dressed.",
      defaultSeverity: "Minor",
    },
    {
      id: "wvi-09",
      code: "WVI-09",
      title: "Alignment",
      guidance: "Misalignment and visible distortion are within the drawing tolerance.",
      defaultSeverity: "Major",
    },
    {
      id: "wvi-10",
      code: "WVI-10",
      title: "Marking",
      guidance: "The joint is marked with the welder identity and the status the ITP requires.",
      defaultSeverity: "Minor",
    },
  ],
};

const hold: InspectionType = {
  id: "itp-hold",
  name: "ITP hold-point sign-off",
  shortName: "Hold point",
  summary: "Sign-off at a hold or witness point before the next activity starts.",
  standard: "Inspection and test plan hold point",
  referenceLabel: "Hold point",
  referencePlaceholder: "ITP-04.2 Hold 3",
  areaPlaceholder: "Bay 3, module frame grid B-C",
  documentLabel: "ITP / drawing",
  documentPlaceholder: "ITP-HY-220 Rev 2 / HY-220-GA-003 Rev D",
  items: [
    {
      id: "itp-01",
      code: "ITP-01",
      title: "Document revision",
      guidance: "The approved drawing, specification and ITP revision are the copies at the workface.",
      defaultSeverity: "Major",
    },
    {
      id: "itp-02",
      code: "ITP-02",
      title: "Preceding activity",
      guidance: "The preceding activity is accepted and the record is available.",
      defaultSeverity: "Major",
    },
    {
      id: "itp-03",
      code: "ITP-03",
      title: "Material traceability",
      guidance: "Materials are identified and trace to the material certificates.",
      defaultSeverity: "Critical",
    },
    {
      id: "itp-04",
      code: "ITP-04",
      title: "Dimensions and setting-out",
      guidance: "Dimensions, orientation and setting-out match the drawing.",
      defaultSeverity: "Major",
    },
    {
      id: "itp-05",
      code: "ITP-05",
      title: "Workmanship",
      guidance: "Workmanship meets the specification. No punch item blocks this hold.",
      defaultSeverity: "Major",
    },
    {
      id: "itp-06",
      code: "ITP-06",
      title: "Witness or waiver",
      guidance: "The required witness is present, or a written waiver is filed with this record.",
      defaultSeverity: "Major",
    },
    {
      id: "itp-07",
      code: "ITP-07",
      title: "Access for inspection",
      guidance: "Access, lighting and the permit allow a proper inspection.",
      defaultSeverity: "Minor",
    },
    {
      id: "itp-08",
      code: "ITP-08",
      title: "Hold-point release",
      guidance: "This hold point can be released for the next activity.",
      defaultSeverity: "Major",
    },
  ],
};

export const INSPECTION_TYPES: InspectionType[] = [weld, hold];

export const SAMPLE_JOINT = {
  projectId: "hy220",
  typeId: "weld-visual",
  reference: "WJ-220-18",
  area: "Bay 3, spool SP-220-11",
  documentRef: "HY-220-ISO-018 Rev B / WPS-SMAW-06",
  inspectorName: "Aoife Kernan",
  managerName: DEFAULT_MANAGER,
};

export function projectById(id: string): Project | undefined {
  return PROJECTS.find((project) => project.id === id);
}

export function typeById(id: string): InspectionType | undefined {
  return INSPECTION_TYPES.find((type) => type.id === id);
}
