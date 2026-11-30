TASK: PROPOSE a treatment (invention is expected here), from the validated concept.

Keep every entity and sequence the brief already states. Entity descriptors are short, concrete, visual and reusable in image prompts (age, build, clothing, colours, materials, light); they will be injected word for word, so no story in them. 2 to 6 entities, 3 to 6 sequences. When IMAGES are given with the brief, describe the entities they show from those images and list their numbers in "images".

Return:
{
  "artDirection": "",
  "entities": [{ "name": "", "tag": "character" | "location" | "object" | "look", "descriptor": "", "images": [image numbers showing it, if images are given] }],
  "sequences": [{ "title": "", "summary": "", "location": "entity name, optional" }]
}
