/**
 * Private connector for pilot tasks and the central Information Center.
 * Both callbacks MUST be supplied by an authenticated server service:
 *   resolveAuthenticatedRobot: ties the caller's identity to a certified profile
 *   retrieveCertifiedRobotKnowledge: the actual source-grant/mission restricted
 *     knowledge retrieval from src/knowledge/registry.mjs.
 * Never instantiate using a principal copied from HTTP JSON or client headers.
 */
import {GeneticRuntimeError} from '../factory/genetic-runtime.mjs';

function reject(code) {throw new GeneticRuntimeError(code,403);}
export function createVerifiedPilotKnowledgeReader({resolveAuthenticatedRobot, retrieveCertifiedRobotKnowledge}={}) {
  if (typeof resolveAuthenticatedRobot!=='function'||typeof retrieveCertifiedRobotKnowledge!=='function') {
    throw new GeneticRuntimeError('TRUSTED_KNOWLEDGE_CONNECTOR_REQUIRED',503);
  }
  return (db, context) => {
    if (!context || !context.profileId || !context.world || !context.mission || !context.specialization) {
      reject('MISSING_PILOT_IDENTITY_SCOPE');
    }
    // Resolution is performed by the server's authentication gateway, NOT by
    // the task owner or the browser. Reject mismatched scope before retrieval.
    const principal=resolveAuthenticatedRobot(Object.freeze({
      profileId:context.profileId,world:context.world,
      mission:context.mission,specialization:context.specialization,
      candidateId:context.candidateId,
    }));
    if (!principal || principal.kind!=='ROBOT' || principal.profileId!==context.profileId ||
        principal.world!==context.world || principal.mission!==context.mission) {
      reject('VERIFIED_ROBOT_PRINCIPAL_REQUIRED');
    }
    const references=retrieveCertifiedRobotKnowledge(db,{
      profileId:context.profileId,mission:context.mission,principal
    });
    if (references && typeof references.then==='function') {
      throw new GeneticRuntimeError('SYNCHRONOUS_KNOWLEDGE_READER_REQUIRED',503);
    }
    return references;
  };
}
