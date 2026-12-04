import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { readFileSync } from "fs";
import { resolve } from "path";
import { createServer } from "./server.js";
import { jsonResponse } from "./test-utils.js";

const pkg = JSON.parse(readFileSync(resolve(__dirname, "..", "package.json"), "utf8"));

const LOOKUP_TOOLS = ["Get_Current_KRS_Record", "Get_Full_KRS_Record", "Check_KRS_Status", "Get_KRS_Entry_History", "Get_KRS_Entity_Profile"];
const KRS = "0000012345";

type Tool = Awaited<ReturnType<Client["listTools"]>>["tools"][number];

/** Talks to the server the way an MCP client does – over an in-memory transport, through the public protocol. */
describe("MCP Server", () => {
  let client: Client;
  let tools: Record<string, Tool>;

  beforeAll(async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await createServer().connect(serverTransport);
    client = new Client({ name: "test-harness", version: "1.0.0" });
    await client.connect(clientTransport);
    tools = Object.fromEntries((await client.listTools()).tools.map((tool) => [tool.name, tool]));
  });

  afterAll(async () => {
    await client.close();
  });

  afterEach(() => jest.restoreAllMocks());

  const properties = (name: string) => Object.keys(tools[name].inputSchema.properties ?? {});

  it("has correct server name and version matching package.json", () => {
    expect(client.getServerVersion()).toMatchObject({ name: "KRS Poland MCP Server", version: pkg.version });
  });

  it("registers Get_Current_KRS_Record tool as read-only", () => {
    const tool = tools["Get_Current_KRS_Record"];
    expect(tool).toBeDefined();
    expect(tool.description).toContain("current extract (odpis aktualny)");
    expect(tool.title).toBe("KRS current extract (raw)");
    expect(tool.annotations).toEqual({ readOnlyHint: true, openWorldHint: true });
  });

  it("registers Get_Full_KRS_Record tool as read-only", () => {
    const tool = tools["Get_Full_KRS_Record"];
    expect(tool).toBeDefined();
    expect(tool.description).toContain("full extract (odpis pełny)");
    expect(tool.title).toBe("KRS full extract (raw)");
    expect(tool.annotations).toEqual({ readOnlyHint: true, openWorldHint: true });
  });

  it("lets both extract tools return selected sections only", () => {
    for (const name of ["Get_Current_KRS_Record", "Get_Full_KRS_Record"]) {
      expect(properties(name)).toEqual(["krs", "rejestr", "dzialy"]);
      expect(tools[name].description).toContain("dzialy");
    }
  });

  it("registers Check_KRS_Status tool as read-only", () => {
    const tool = tools["Check_KRS_Status"];
    expect(tool).toBeDefined();
    expect(tool.title).toBe("KRS status and risk signals");
    expect(tool.description).toContain("risk signals");
    expect(tool.annotations).toEqual({ readOnlyHint: true, openWorldHint: true });
  });

  it("registers Check_KRS_Watchlist tool as read-only", () => {
    const tool = tools["Check_KRS_Watchlist"];
    expect(tool).toBeDefined();
    expect(tool.title).toBe("KRS watchlist: new entries");
    expect(tool.description).toContain("daily KRS bulletin");
    expect(tool.annotations).toEqual({ readOnlyHint: true, openWorldHint: true });
    expect(properties("Check_KRS_Watchlist").sort()).toEqual(["data", "doDaty", "krs", "odDaty", "szczegoly"]);
    expect(tool.inputSchema.required).toEqual(["krs"]);
  });

  it("registers Get_KRS_Entry_History tool as read-only", () => {
    const tool = tools["Get_KRS_Entry_History"];
    expect(tool).toBeDefined();
    expect(tool.title).toBe("KRS entry history");
    expect(tool.description).toContain("history");
    expect(tool.annotations).toEqual({ readOnlyHint: true, openWorldHint: true });
    expect(properties("Get_KRS_Entry_History")).toEqual(["krs", "rejestr", "odDaty", "numerWpisu", "limit"]);
  });

  it("registers Get_KRS_Entity_Profile tool", () => {
    const tool = tools["Get_KRS_Entity_Profile"];
    expect(tool).toBeDefined();
    expect(tool.title).toBe("KRS entity profile");
    expect(tool.description).toContain("Personal data is never returned");
  });

  it("registers exactly 6 tools", () => {
    expect(Object.keys(tools)).toHaveLength(6);
  });

  it("gives every tool a readable title – words for people, not a slug or the tool name", () => {
    for (const [name, tool] of Object.entries(tools)) {
      expect({ name, title: tool.title }).toEqual({ name, title: expect.stringMatching(/^KRS( [^\s_-]+)+$/) });
    }
  });

  it("makes rejestr optional everywhere – P and S are checked in turn when it is omitted", () => {
    for (const name of LOOKUP_TOOLS) {
      expect(properties(name)).toEqual(expect.arrayContaining(["krs", "rejestr"]));
      expect({ name, required: tools[name].inputSchema.required }).toEqual({ name, required: ["krs"] });
    }
  });

  it("marks every tool as read-only", () => {
    for (const [name, tool] of Object.entries(tools)) {
      expect({ name, annotations: tool.annotations }).toEqual({ name, annotations: { readOnlyHint: true, openWorldHint: true } });
    }
  });

  it("registers the weryfikacja-kontrahenta prompt with krs, rejestr and kontekst arguments", async () => {
    const { prompts } = await client.listPrompts();
    const prompt = prompts.find((p) => p.name === "weryfikacja-kontrahenta");
    expect(prompt).toBeDefined();
    expect(prompt?.title).toBe("Weryfikacja kontrahenta w KRS");
    expect(prompt?.arguments?.map(({ name, required }) => ({ name, required: required ?? false }))).toEqual([
      { name: "krs", required: true },
      { name: "rejestr", required: false },
      { name: "kontekst", required: false },
    ]);
  });

  it("builds the prompt from validated arguments", async () => {
    const result = await client.getPrompt({ name: "weryfikacja-kontrahenta", arguments: { krs: KRS, rejestr: "p" } });

    const [message] = result.messages;
    expect(message.content).toMatchObject({ type: "text" });
    expect(message.content.type === "text" && message.content.text).toContain(`Check_KRS_Status (krs: "${KRS}", rejestr: "P")`);
  });

  it("passes validated arguments to the tool handler", async () => {
    const fetchSpy = jest.spyOn(global, "fetch").mockResolvedValue(
      jsonResponse(200, { odpis: { naglowekA: { numerKRS: KRS }, dane: { dzial1: { danePodmiotu: { nazwa: "SPÓŁKA TESTOWA" } }, dzial2: {} } } })
    );

    const result = await client.callTool({ name: "Get_Current_KRS_Record", arguments: { krs: KRS, rejestr: "s", dzialy: [2] } });

    expect(result.isError).toBeFalsy();
    const [content] = result.content as Array<{ type: string; text: string }>;
    expect(content.text.split("\n")[0]).toBe(`Odpis aktualny – SPÓŁKA TESTOWA (KRS ${KRS}), rejestr S`);
    expect(content.text).toContain("tylko dział 2");
    expect(String(fetchSpy.mock.calls[0][0])).toContain("rejestr=S");
  });

  it("advertises an object output schema for the analytical tools and none for the raw extracts", () => {
    const withOutput = Object.values(tools)
      .filter((tool) => tool.outputSchema)
      .map((tool) => tool.name)
      .sort();
    expect(withOutput).toEqual(["Check_KRS_Status", "Check_KRS_Watchlist", "Get_KRS_Entity_Profile", "Get_KRS_Entry_History"]);
    for (const name of withOutput) expect({ name, type: tools[name].outputSchema?.type }).toEqual({ name, type: "object" });
  });

  it("returns structured content that the SDK validated against the output schema", async () => {
    jest.spyOn(global, "fetch").mockImplementation(async (input) =>
      String(input).includes("OdpisAktualny")
        ? jsonResponse(200, { odpis: { naglowekA: { numerKRS: KRS }, dane: { dzial1: { danePodmiotu: { nazwa: "SPÓŁKA TESTOWA" } } } } })
        : jsonResponse(404)
    );

    const found = await client.callTool({ name: "Check_KRS_Status", arguments: { krs: KRS, rejestr: "P" } });
    const missing = await client.callTool({ name: "Get_KRS_Entry_History", arguments: { krs: KRS, rejestr: "P" } });

    expect(found.isError).toBeFalsy();
    expect(found.structuredContent).toMatchObject({ wynik: "raport", krs: KRS, rejestr: "P", nazwa: "SPÓŁKA TESTOWA" });
    expect(missing.isError).toBeFalsy();
    expect(missing.structuredContent).toEqual({ wynik: "nie_znaleziono", krs: KRS, sprawdzoneRejestry: ["P"] });
  });

  it("reports invalid arguments as a tool error without calling the KRS API", async () => {
    const fetchSpy = jest.spyOn(global, "fetch");

    const result = await client.callTool({ name: "Check_KRS_Status", arguments: { krs: "12345" } });

    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain("Numer KRS powinien mieć 10 cyfr");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
